import type { Express } from "express";
import { SERVICE_CONTENT } from "../../client/src/constants/serviceContent";
import { publishedArticles } from "./data";
import { BASE_URL } from "./html";

const page = (title: string, path: string) => `- [${title}](${BASE_URL}${path})`;

export function registerLlmsTxt(app: Express) {
  app.get("/llms.txt", async (_req, res) => {
    let guides: string[] = [];
    try {
      guides = (await publishedArticles()).slice(0, 15).map((a) => page(a.title, `/articles/${a.slug}`));
    } catch (error) {
      console.error("[SEO] llms.txt could not list articles:", error);
    }
    res.type("text/plain; charset=utf-8").send(`# Private InHome CareGiver

> Private pay, non-medical in-home care for seniors in Massachusetts, plus a directory of Massachusetts senior care facilities.

## Contact
- Phone: +1 (617) 686-0595
- Email: info@privateinhomecaregiver.com
- Office: 3 Cabot Place, Ste. 10A, Stoughton, MA 02072
- ${page("Request a consultation", "/consultation").slice(2)}

## Services
${Object.values(SERVICE_CONTENT).map((s) => `${page(s.title, `/${s.key}/massachusetts`)}: ${s.tagline}`).join("\n")}
${page("Senior concierge services", "/concierge-services/massachusetts")}
${page("Non-medical transportation", "/non-medical-transportation/massachusetts")}

Care is paid privately. MassHealth, Medicaid and Medicare are not accepted for home care.

## Coverage
Massachusetts only. ${page("Cities and towns served", "/locations").slice(2)}

## Facility directory
Listings are compiled from Google Places and may be out of date. Confirm details with the facility. Private InHome CareGiver does not operate these facilities.
${page("All facilities", "/facilities")}
${page("Hospitals", "/find-hospital")}

## Guides
${page("Home care in Massachusetts", "/home-care/massachusetts")}
${page("Nursing homes in Massachusetts", "/nursing-homes/massachusetts")}
${page("Assisted living in Massachusetts", "/assisted-living/massachusetts")}
${page("Memory care in Massachusetts", "/memory-care/massachusetts")}
${page("Hospice and palliative care in Massachusetts", "/hospice-palliative-care/massachusetts")}
${page("Aging resources", "/aging-resources")}
${page("Podcasts", "/podcasts")}
${page("All articles", "/articles")}
${guides.join("\n")}
`);
  });
}
