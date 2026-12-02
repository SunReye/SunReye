# DOP20 samples

Recorded once on 2026-12-02 from the Hessian aerial-image WMS (layer `he_dop20_rgb`, 0.2 m,
EPSG:25832) at a public place, Wiesbaden Schlossplatz (50.0826 N, 8.2416 E), never a home. The
tests read these files in place of the network.

Licence: Datenlizenz Deutschland – Zero – Version 2.0 (dl-de/zero-2.0),
https://www.govdata.de/dl-de/zero-2-0. The service's terms (§ 18 HVGG): any use is allowed without
restriction or condition; a source note, if given, must say that the data were changed.
Source: Geobasisdaten © Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG), DOP20.

| File | What it is | Request (`…/cgi-bin/lika-services/ogc-free-images.ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=he_dop20_rgb&STYLES=&CRS=EPSG:25832&` then) |
| --- | --- | --- |
| `schlossplatz.jpg` | 100 m square round the place, 500 × 500 px | `BBOX=445691.15,5548040.04,445791.15,5548140.04&WIDTH=500&HEIGHT=500&FORMAT=image/jpeg` |
| `outside.jpg` | what the service answers outside its extent: an all-white JPEG with HTTP 200 (a 100 m square at 51.9 N, 9.5 E) | `BBOX=534351.60,5749984.15,534451.60,5750084.15&WIDTH=500&HEIGHT=500&FORMAT=image/jpeg` |
| `service-error.xml` | an error, which the service answers with HTTP 200 and a `text/xml` body | the first request with `WIDTH=3001` |
