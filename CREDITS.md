# Credits & Attribution

This project vendors a setup around an existing open-source project. The actual scraping engine is **not**
written here — full credit goes to the original authors.

## Scraping engine (upstream)

- **Project:** google-maps-scraper
- **Author:** **Georgios Komninos** ([@gosom](https://github.com/gosom))
- **Repository:** https://github.com/gosom/google-maps-scraper
- **License:** MIT License — Copyright (c) 2023 Georgios Komninos
- **Docker image used:** `gosom/google-maps-scraper`

`docker-compose.yml` pulls and runs the official published Docker image. It does **not** modify or
redistribute the upstream source code.

## Wrapper kit

- **Project:** google-maps-scraper-kit
- **Author:** Mahanaicoach
- **Repository:** https://github.com/Mahanaicoach/google-maps-scraper-kit
- **License:** MIT

`scripts/scrape.sh`, `scripts/scrape.py`, and `examples/` are vendored from the kit above.

## Upstream license (reproduced as required by MIT)

```
MIT License

Copyright (c) 2023 Georgios Komninos

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

If you found this useful, please **star the upstream repo** to support the original author:
https://github.com/gosom/google-maps-scraper

## Responsible use

Scraping Google Maps is against Google's Terms of Use. Keep volume modest (one job at a time, low
`depth`, proxies for larger runs), treat output as leads to verify (not a redistributable dataset),
and comply with data-protection law (GDPR/CCPA/CAN-SPAM) when storing or contacting scraped
phones/emails.
