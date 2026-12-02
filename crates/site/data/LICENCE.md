# Region outlines

`src/region/hessen.rs` holds Hessen's boundary from the BKG's Verwaltungsgebiete 1:250 000
(VG250, state `Hessen`, land area, status of 2025-04-11), fetched once on 2026-12-02 from
`https://sgx.geodatenzentrum.de/wfs_vg250` as `vg250:vg250_lan`, then simplified (Douglas-Peucker at
0.001°, about 100 m) and rounded to 0.0001°.

Licence: Datenlizenz Deutschland – Namensnennung – Version 2.0 (dl-de/by-2-0),
https://www.govdata.de/dl-de/by-2-0.

Source note: © GeoBasis-DE / BKG (2025) dl-de/by-2-0, **verändert** (simplified).
Data sources: https://sg.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf

The outline only tells, offline, whether a position lies in the region; no service reads it.
