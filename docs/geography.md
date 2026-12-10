# Local geography reference

GeoNames (https://www.geonames.org/), Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Commercial use permitted; data supplied as-is, not exhaustive or guaranteed current. Source files and schema: https://download.geonames.org/export/dump/readme.txt.

Relationship Agent compiles cities500, admin1/admin2, and countryInfo into a separate ignored gzip reference file at .data/geography/cities500-v1.json.gz. The transformed snapshot retains public GeoNames IDs, official/ASCII city names, region/district and country, coordinates rounded to five decimals, population, source SHA-256 hashes and download time. It excludes historical/opaque aliases, non-city features and contact data. No source data or private coordinates committed. Only the fixed public data URLs are requested by the installer. Searches run locally on the server; nothing about a contact is sent to GeoNames or a tile/geocoding service. The file can be reconstructed independently of the personal relationship backup.

The existing production build invokes a bounded first-use install via Python 3 standard library. Existing usable reference is reused; no background updates. Install failure leaves an existing snapshot untouched and does not prevent the application from running. Run npm run geography:install to retry or deliberately refresh the public reference. CI tests use fictional fixtures, with a distinct public-data smoke check. No new package, account, API key, subscription or paid service.

## Home evidence and coverage

People and the contact card resolve the same dated Location field on the server. The field retains the original wording, source, date, alternatives and owner confirmations. An explicit home label or present-tense residence statement establishes meaning. Work, headquarters, profile metadata, travel, prior residence and a possible move supply no current home city. The legacy conversation City contract supports a qualified city when its source is attributable. A place with unclear meaning stays available on the person’s record.

| Coverage | Evidence | Where it appears |
| --- | --- | --- |
| Recorded | The primary residence has dated, attributable evidence and one qualified reference match. Matching uses official/ASCII city names, stated region/country, supported postal notation and bounded metro/neighborhood wording. A separate home state, province, region or country may qualify the city when the same dated source supports both exact facts. | Filled marker, list, location facets and radius coverage. |
| Possible | An explicitly recorded residence has exactly one bare-name match in the installed reference. The reference is incomplete and uniqueness can change between snapshots. | Dashed marker, possible-city filter and labeled list/city panel. A mixed cluster has a dashed rim. Keyword search can find the city name. Qualified location facets and radius matches require a recorded city. |
| Unmapped | No home evidence, unclear meaning, insufficient qualification, competing dated evidence, uncertain attribution, several city matches, unsupported wording, a missing city or an unavailable local reference. | Aggregate coverage and expandable reasons in the map. Each person has an inline home-city action and a link to their home field and evidence. |

A marker describes a public city center. It adds no fact to memory and establishes no street location or independent verification of current residence. Coordinates are transmitted separately from people and deduplicated by city ID. Filters and sorting supply one population to both views. A radius uses the original latitude and longitude and treats possible and unmapped homes as unknown.

Choose **Add home city** under “Not on the map” or **Confirm city** beside a person with a possible city. The latter opens with the candidate filled in. Bare names prompt for a qualified local match. Saving appends a person-scoped home confirmation and retains earlier sources. The map refreshes its markers, coverage and radius membership while preserving the active filters and viewport. If the person's record changed while the form was open, the map refreshes it for review before accepting another edit.

## Map projection

The base used equal steps in both latitude and longitude. At 60° latitude one degree of longitude spans roughly half the ground distance of a degree of latitude, so that projection made local shapes twice as wide relative to their height. Bounded spherical Web Mercator preserves local angles and gives regional views more familiar proportions. It exaggerates area toward the poles. An equal-area world overview would better compare areas but would change local shapes. The directory emphasizes exploring groups around cities.

The static paths and public markers use the same 360-unit Web Mercator square. Its x coordinate is longitude + 180 and its y coordinate is 180 − (180/π) × asinh(tan(latitude in radians)). Latitude is bounded at ±85.05112878° for drawing. Points farther poleward project to the display limit. The SVG uses one uniform scale. Horizontal panning wraps. Fit uses the shortest longitude arc containing the filtered cities. Vertical panning stops at the polar margins. Screen-space clusters retain their member cities and counts at each zoom. A cluster does not define a geographic radius.

### Public basemap provenance

Made with Natural Earth (public domain, https://www.naturalearthdata.com/about/terms-of-use/). Derived from Natural Earth's 1:110m GeoJSON files in https://github.com/nvkelso/natural-earth-vector, using the existing three-decimal source vertices and rounding projected coordinates to three decimals. Shape geometry is split at the date line. Only vector geometry is retained, in src/lib/network-map-basemap.ts. No private data is included. Generalized borders are reference context, not a legal or political determination.

- land: geojson/ne_110m_land.geojson (Git blob 04811d72fff2701ec67587e30ad8942675b511e3)
- countries: geojson/ne_110m_admin_0_boundary_lines_land.geojson (Git blob 7242ec1f6c8b9bbe46cd4982877d7af8afa2c1e0)
- regions: geojson/ne_110m_admin_1_states_provinces_lines.geojson (Git blob 1c90e3284aa194ab29e0f2f2bed1a7f3d722a211)
- lakes: geojson/ne_110m_lakes.geojson (Git blob 1225bab890f0b29f19089f9ce36820407ee34913)

Radius queries on Relationships are removable criteria intersected with all other filters, e.g. "Who do I know within 50 miles of Denver, CO?" or "Which of these are within 50 miles of Denver, CO?". The radius must be positive and at most 5,000 miles or kilometers. An explicit city qualifier takes precedence. For read-only searches, the bare names Denver, Boston, Seattle and Chicago default to Colorado, Massachusetts, Washington and Illinois respectively when their qualified US reference resolves to one city. The removable filter displays that destination. This bounded list works with the full and preview references. Neither population rank nor a single bare-name hit establishes sufficient confidence. Other names offer qualified local choices, retaining the question’s distance, units and active criteria. A missing city asks for a different destination. Contact addresses, workplaces, device location and directory filters supply no implicit qualifier. Mean spherical Earth great-circle distance (6,371.0088 km), not driving distance or address precision. Classification uses unrounded distance; displayed distance is rounded. Contacts with no usable recorded home city are not counted outside the radius; show unknown coverage among other matching criteria. No location permission, external requests, model calls or writes. Map uses the same filtered people; no drawn radius boundary or destination pin yet.

A residence can include a qualified city followed by a parenthesized, comma-separated or explicitly introduced metro area or named neighborhood. The city and qualifier must resolve on their own. A named metro center must also occur in the same reference region. Cross-region metros and unfamiliar descriptions may need confirmation. The contact card groups equivalent observations by GeoNames city ID while retaining their wording, dates and sources. Directory facets, map markers and radius coverage use the same resolution.

## Fictional acceptance

The `people-map` preview seeds thirteen invented people with a small, fixed city reference. Start the reviewed commit using the [release launcher](functional-release-preview.md), then run `python3 scripts/people-map-acceptance.py` at 1280 and 390 px. On base `b46d144`, four people mapped and nine were excluded. The candidate records six, marks one possible and excludes six. These counts describe this fixture only.

The preview searches [nine city entries](../fixtures/release-cities.json). Boston is included under Massachusetts and MA. Cambridge, Massachusetts is absent, so either spelling of its state gives a lookup miss. Correct the text in the same field and save again. Outside the release preview, coverage depends on the installed GeoNames reference.

| Fictional person | Base | Expected result and basis |
| --- | --- | --- |
| Mara Vale | Mapped | Recorded Denver, Colorado. |
| Eden Brook | Review | Possible Reykjavík from one bare city match. |
| Paz Winter-Rose de la Vega | Unknown | Recorded Montréal from an explicit current residence statement and QC. |
| Ira Linden | Review | Recorded Springfield, Illinois. The same dated source supplies the home state. |
| Nell Reed | Mapped | Recorded Springfield, Massachusetts, distinct from Ira’s Springfield. |
| Remy Sage | Review | Several cities named Paris match. Population cannot choose one. |
| Tao Birch | Mapped | Recorded Boulder. The stated Denver metro is supplementary. |
| Sol Grove | Review | The reference lacks the stated Canadian city. |
| Wren Finch | Mapped | The later Paris, France home succeeds Denver. A possible Boston move supplies no home change. |
| Lane Moss | Review | A newer Boston observation conflicts with an owner-confirmed Denver home. |
| Kit Harbor | Unknown | Work and profile places only. |
| Juno Lark | Unknown | The relationship has a place with unclear meaning. |
| Ash Fern | Unknown | No location evidence. |

After checking the initial coverage at both widths, the rehearsal saves Springfield, Illinois for Lane, Boulder for Ash and the suggested Reykjavík for Eden. Nine people then have recorded homes across seven cities. Four people remain unmapped. The 50-mile Denver radius contains Mara, Tao and Ash. The final checks correct a failed Cambridge entry in the open field using both Boston state spellings and a pasted multiword region for Reykjavík. Restart the disposable preview to repeat from the original thirteen records.

Additional regression cases exercise an unavailable reference, unsupported wording, uncertain sources, same-name ambiguity, stale edits, replayed submissions and preservation of earlier evidence. The public reference can differ from the fixture. Live coverage requires a separate owner review.
