"""Compile the free GeoNames cities500 dump into a local reference.

GeoNames, https://www.geonames.org/, CC BY 4.0.
Fixed public HTTPS requests only. No contact data, credentials or user queries.
"""
import argparse
import datetime
import gzip
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile
import urllib.request
import zipfile

BASE = "https://download.geonames.org/export/dump/"
FILES = {"cities500.zip": 35*1024**2, "admin1CodesASCII.txt": 4*1024**2,
         "admin2Codes.txt": 16*1024**2, "countryInfo.txt": 1024**2}
MAX_JSON = 100*1024**2
TARGET = Path(".data/geography/cities500-v1.json.gz")
FEATURES = {"PPL","PPLA","PPLA2","PPLA3","PPLA4","PPLA5","PPLC","PPLG","PPLL"}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Unexpected reference redirect")

def fetch_public(name):
    if name not in FILES:
        raise ValueError("Unsupported reference file")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler(), NoRedirect())
    request = urllib.request.Request(BASE+name, headers={"User-Agent":"RelationshipAgent-Geography/1.0", "Accept-Encoding":"identity"})
    with opener.open(request, timeout=25) as response:
        if response.geturl() != BASE+name:
            raise ValueError("Unexpected reference URL")
        data = response.read(FILES[name]+1)
    if not data or len(data)>FILES[name]:
        raise ValueError("Reference download size invalid")
    return data

def lines(data):
    return (line.split("\t") for line in data.decode("utf-8").splitlines() if line and not line.startswith("#"))

def name_ok(value, limit=200):
    return bool(value and len(value)<=limit and all(ord(c)>=32 and ord(c)!=127 for c in value))

def compile_snapshot(files, production=True):
    if set(files)!=set(FILES):
        raise ValueError("Reference files missing")
    countries = {r[0]:[r[4],r[1]] for r in lines(files["countryInfo.txt"])
                 if len(r)>=5 and re.fullmatch("[A-Z]{2}",r[0]) and re.fullmatch("[A-Z]{3}",r[1]) and name_ok(r[4])}
    def admins(name):
        return {r[0]:[r[1],r[2] if name_ok(r[2]) else r[1]] for r in lines(files[name])
                if len(r)==4 and name_ok(r[0],100) and name_ok(r[1])}
    regions,districts=admins("admin1CodesASCII.txt"),admins("admin2Codes.txt")
    with zipfile.ZipFile(io.BytesIO(files["cities500.zip"])) as archive:
        entry=archive.getinfo("cities500.txt")
        if entry.is_dir() or not 0<entry.file_size<=160*1024**2:
            raise ValueError("Reference archive size invalid")
        rows=archive.read(entry) # CRC verified, never extract member paths
    records=[]
    seen=set()
    invalid=0
    for r in lines(rows):
        if len(r)!=19:
            invalid+=1
            continue
        if r[6]!="P" or r[7] not in FEATURES:
            continue
        try:
            ident,lat,lon,pop=int(r[0]),float(r[4]),float(r[5]),int(r[14] or "0")
            if (ident<=0 or ident in seen or pop<0 or not math.isfinite(lat) or not math.isfinite(lon)
                or not -90<=lat<=90 or not -180<=lon<=180 or not name_ok(r[1]) or r[8] not in countries):
                raise ValueError("Invalid place")
            cc,region,district=r[8],r[10],r[11]
            a1=regions.get(cc+"."+region,["",""])
            a2=districts.get(cc+"."+region+"."+district,["",""])
            # Official and ASCII spellings only. The untyped alternate-name
            # column can contain obsolete names, aliases and airport codes.
            records.append([ident,r[1],r[2] if name_ok(r[2]) else r[1],cc,countries[cc][0],countries[cc][1],
                region if name_ok(region,20) else "",a1[0],a1[1],a2[0],a2[1],round(lat,5),round(lon,5),pop])
            seen.add(ident)
        except (ValueError,OverflowError):
            invalid+=1
    if not records or (production and (not 100000<=len(records)<=500000 or len(countries)<150
                    or len(regions)<1000 or len(districts)<10000 or len({r[3] for r in records})<100 or invalid>1000)):
        raise ValueError("Reference format or coverage validation failed")
    return {"version":1,"provider":"GeoNames","dataset":"cities500","license":"CC-BY-4.0",
            "downloadedAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "sourceSha256":{name:hashlib.sha256(data).hexdigest() for name,data in files.items()},"records":records}

def check_target(target):
    for directory in (target.parent.parent,target.parent):
        if directory.is_symlink():
            raise ValueError("Reference path must not be a symlink")
    if target.is_symlink() or (target.exists() and not target.is_file()):
        raise ValueError("Unsafe reference target")

def save_snapshot(doc,target=TARGET):
    check_target(target)
    target.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    check_target(target)
    payload=json.dumps(doc,ensure_ascii=False,separators=(",",":")).encode("utf-8")
    if len(payload)>MAX_JSON:
        raise ValueError("Compiled reference too large")
    fd,temp=tempfile.mkstemp(prefix=".cities500-",dir=target.parent)
    try:
        with os.fdopen(fd,"wb") as output:
            with gzip.GzipFile(fileobj=output,mode="wb",compresslevel=6,mtime=0) as stream:
                stream.write(payload)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temp,target)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)

def usable_snapshot(target=TARGET):
    check_target(target)
    if not target.is_file() or target.stat().st_size>35*1024**2:
        return False
    try:
        with gzip.open(target,"rb") as stream:
            raw=stream.read(MAX_JSON+1)
        if len(raw)>MAX_JSON:
            return False
        doc=json.loads(raw)
        return (doc.get("version")==1 and doc.get("provider")=="GeoNames" and doc.get("dataset")=="cities500"
                and doc.get("license")=="CC-BY-4.0" and isinstance(doc.get("records"),list)
                and 100000<=len(doc["records"])<=500000 and set(doc.get("sourceSha256",{}))==set(FILES))
    except (OSError,EOFError,ValueError,TypeError,AttributeError):
        return False

def install(if_missing):
    if if_missing and usable_snapshot():
        print("Public GeoNames reference already installed.")
        return
    check_target(TARGET)
    doc=compile_snapshot({name:fetch_public(name) for name in FILES})
    # Sanity checks against unrelated public locations.
    records=doc["records"]
    if not any(r[1].lower()=="paris" and r[3]=="FR" for r in records):
        raise ValueError("Expected public city missing")
    save_snapshot(doc)
    print("Installed "+str(len(records))+" public GeoNames records (CC BY 4.0).")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--if-missing",action="store_true")
    args=parser.parse_args()
    try:
        install(args.if_missing)
    except Exception:
        # Do not log upstream response bodies or environmental details.
        print("GeoNames installation did not complete. Previous reference preserved.",file=sys.stderr)
        sys.exit(1)
