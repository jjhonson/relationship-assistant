# Local geography reference

GeoNames (https://www.geonames.org/), Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Commercial use permitted; data supplied as-is, not exhaustive or guaranteed current. Source files and schema: https://download.geonames.org/export/dump/readme.txt.

Relationship Agent compiles cities500, admin1/admin2, and countryInfo into a separate ignored gzip reference file at .data/geography/cities500-v1.json.gz. The transformed snapshot retains public GeoNames IDs, official/ASCII city names, region/district and country, coordinates rounded to five decimals, population, source SHA-256 hashes and download time. It excludes historical/opaque aliases, non-city features and contact data. No source data or private coordinates committed. Only the fixed public data URLs are requested by the installer. Searches run locally on the server; nothing about a contact is sent to GeoNames or a tile/geocoding service. The file can be reconstructed independently of the personal relationship backup.

The existing production build invokes a bounded first-use install via Python 3 standard library. Existing usable reference is reused; no background updates. Install failure leaves an existing snapshot untouched and does not prevent the application from running. Run npm run geography:install to retry or deliberately refresh the public reference. CI tests use fictional fixtures, with a distinct public-data smoke check. No new package, account, API key, subscription or paid service.

Contact-card resolution is read-only: it checks the currently projected, sourced home location, never a work/profile city. A uniquely matched explicitly qualified city gets a canonical display; a bare name with one dataset hit is a suggestion, not verified residence. Multiple matches remain ambiguous, sorted by population only for review; districts help distinguish same-state names. A missing match does not prove a location is invalid. Confirm/correct using the existing scoped Home location input; evidence and dates remain intact. Do not plot unresolved or merely suggested locations as confirmed. Coordinates describe a city reference point, not a person's address. Qualified exact matches also do not prove the person still lives there. The directory now has a local city-level map view. Destination radius matching is not implemented yet.

The map receives the same filtered people as the list and separate, deduplicated public GeoNames city reference coordinates keyed by city ID. The person projection remains coordinate-free. Only uniquely qualified, non-conflicting recorded home cities are mapped; unknown, review and missing references remain accessible separately. The map is a local SVG, with screen-space clustering, city selection, zoom/pan and fit-to-results. No location, map tile, imagery, tracking, geocoder or third-party requests are made by the map. This is a low-resolution overview using a simple equirectangular projection, not navigation or a calculation of distance. Marker clusters are visual groupings, not a proximity criterion. Recorded residence is not independently verified current. No relationship-worth rankings.

### Public basemap provenance

Made with Natural Earth (public domain, https://www.naturalearthdata.com/about/terms-of-use/). Derived from Natural Earth's 1:110m GeoJSON files in https://github.com/nvkelso/natural-earth-vector, using x=longitude+180 and y=90-latitude, rounded to three decimals. Only vector geometry is retained, in src/lib/network-map-basemap.ts. No private data is included. Generalized borders are reference context, not a legal or political determination.

- land: geojson/ne_110m_land.geojson (Git blob 04811d72fff2701ec67587e30ad8942675b511e3)
- countries: geojson/ne_110m_admin_0_boundary_lines_land.geojson (Git blob 7242ec1f6c8b9bbe46cd4982877d7af8afa2c1e0)
- regions: geojson/ne_110m_admin_1_states_provinces_lines.geojson (Git blob 1c90e3284aa194ab29e0f2f2bed1a7f3d722a211)
- lakes: geojson/ne_110m_lakes.geojson (Git blob 1225bab890f0b29f19089f9ce36820407ee34913)

Future: destination-radius matching against public city reference points with explicit approximate distance semantics, plus conversational geographic search. No external itinerary or contact queries.
