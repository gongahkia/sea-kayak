export type RouteItem = {
  url: string
  title: string
  description: string
  published?: string
  citation?: string
}

const TITLE_PREFIX_SOURCE: Record<string, string> = {
  "SAL Prac": "SAL Practitioner",
  "SAL Ann Rev": "SAL Annual Review",
  SAcLJ: "SAcLJ",
  "Asian JM": "Asian JM",
}

function sourceFromTitle(title: string): string {
  const m = title.match(/^\[([^\]]+)\]/)
  if (!m) return ""
  return TITLE_PREFIX_SOURCE[m[1].trim()] || ""
}

export function getSource(url: string, title: string = ""): string {
  try {
    const u = new URL(url)
    const h = u.hostname.replace(/^www\./, "").toLowerCase()
    const path = u.pathname.toLowerCase()
    const hostMatches = (domain: string) => h === domain || h.endsWith(`.${domain}`)
    if (hostMatches("singaporelawwatch.sg")) return "Singapore Law Watch"
    if (hostMatches("mlaw.gov.sg")) return "MinLaw"
    if (hostMatches("mas.gov.sg")) return "MAS"
    if (hostMatches("ipos.gov.sg")) return "IPOS"
    if (hostMatches("parliament.gov.sg")) return "Parliament"
    if (hostMatches("smulexicon.com")) return "SMU Lexicon"
    if (hostMatches("elitigation.sg") || hostMatches("judiciary.gov.sg")) return "SG Courts"
    if (hostMatches("pdpc.gov.sg")) return "PDPC"
    if (hostMatches("ccs.gov.sg") || hostMatches("cccs.gov.sg")) return "CCS"
    if (hostMatches("agc.gov.sg")) return "AGC"
    if (hostMatches("allenandgledhill.com")) return "Allen & Gledhill"
    if (hostMatches("wongpartnership.com")) return "WongPartnership"
    if (hostMatches("withersworldwide.com")) return "Withers"
    if (hostMatches("dentons.rodyk.com") || hostMatches("rodyk.com")) return "Dentons Rodyk"
    if (hostMatches("twobirds.com")) return "Bird & Bird"
    if (hostMatches("harryelias.com")) return "Harry Elias"
    if (hostMatches("leenlee.com.sg")) return "Lee & Lee"
    if (hostMatches("lawgazette.com.sg")) return "Law Gazette"
    if (
      hostMatches("singaporeinternationalarbitration.wordpress.com") ||
      hostMatches("singaporeinternationalarbitration.com")
    )
      return "SG Arbitration Blog"
    if (hostMatches("lexology.com")) return "Lexology"
    if (hostMatches("blog.nus.edu.sg")) return "NUS Law Research"
    if (hostMatches("law.nus.edu.sg")) return "NUS Law"
    if (hostMatches("journalsonline.academypublishing.org.sg")) return "SAL Academy"
    if (hostMatches("academypublishing.org.sg")) return "SAL Academy"
    if (hostMatches("events.sal.sg")) return "SAL Events"
    if (hostMatches("sal.org.sg")) return "SAL"
    if (hostMatches("store.lawnet.com") || hostMatches("lawnet.com")) return "LawNet"
    if (hostMatches("hungryhippo.huey.xyz")) {
      if (path.includes("sal-practitioner")) return "SAL Practitioner"
      if (path.includes("sal-journal")) return "SAL Journal"
      if (path.includes("law.nus.edu.sg/trail")) return "NUS TRAIL"
      return sourceFromTitle(title)
    }
    return sourceFromTitle(title)
  } catch {
    return sourceFromTitle(title)
  }
}

export function getSourceLabel(url: string, title: string = ""): string {
  const source = getSource(url, title)
  if (source) return source
  if (/^\s*ADV:/i.test(title)) return "Advertisement"
  try {
    const host = new URL(url).hostname.replace(/^www\./, "")
    if (["shorturl.at", "tinyurl.com", "bit.ly", "t.co"].includes(host)) return "Linked source"
    return host || "Legal source"
  } catch {
    return "Legal source"
  }
}

type Publication = { key: string, priority: number, citation?: string }

function publication(url: URL, item: RouteItem): Publication | null {
  const host = url.hostname.replace(/^www\./, "")
  const path = url.pathname
  const lawWatch = host === "singaporelawwatch.sg"
  const secure = url.protocol === "https:" ? 2 : 1
  // Only match citations on the documents themselves. Commentaries can cite the same case.
  const judgment = lawWatch && /^\/Portals\/0\/Docs\/Judgments\//i.test(path)
  const official = (host === "elitigation.sg" && path.startsWith("/gd/s/")) ||
    (host === "ipos.gov.sg" && path.includes("/legal-decision-list/"))
  if (judgment || official) {
    const citation = item.citation || item.title.match(/\[\d{4}\] SG(?:IPOS|ITBR|SCT) \d+$/)?.[0]
    if (citation) return { key: citation, priority: official ? 3 : secure, citation }
  }
  if (host === "sso.agc.gov.sg") {
    const bill = /^\/+Bills-Supp\/(\d+)-(\d{4})\//i.exec(path)
    if (bill) {
      const citation = "Bill No. " + bill[1] + "/" + bill[2]
      return { key: citation, citation, priority: 1 }
    }
  }
  if (host === "parliament.gov.sg" && path.startsWith("/api/media/") && item.citation && /^Bill No\. \d+\/\d{4}$/.test(item.citation)) {
    return { key: item.citation, citation: item.citation, priority: 2 }
  }
  // Restrict headline matching to long titles in known syndication and migration paths.
  const title = item.title.trim().replace(/\s+/g, " ").toLowerCase()
  if (title.length >= 50) {
    if (lawWatch && /^\/Portals\/0\/Commentaries\//i.test(path)) return { key: "commentary:" + title, priority: secure }
    if (host === "lexology.com" && path === "/library/detail.aspx") return { key: "commentary:" + title, priority: 0 }
    if (host === "mlaw.gov.sg") return { key: "minlaw:" + title, priority: path.startsWith("/newsroom/news/") ? 1 : 0 }
  }
  if (lawWatch) return { key: "slw:" + path + url.search, priority: secure }
  return null
}

export function normalizeRouteData(data: unknown): RouteItem[] {
  if (!Array.isArray(data)) return []
  const items: RouteItem[] = []
  const seen = new Set<string>()
  const publications = new Map<string, { index: number, priority: number }>()
  for (const value of data) {
    const raw: unknown = typeof value === "string" ? { url: value } : value
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue
    const item = raw as Record<string, unknown>
    if (typeof item.url !== "string") continue
    const url = item.url.trim()
    if (/[\u0000-\u0020\u007f]/.test(url)) continue
    if ([item.title, item.description, item.published, item.citation].some(field => field != null && typeof field !== "string")) continue
    let parsed: URL
    try {
      parsed = new URL(url)
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) continue
      parsed.hash = ""
      if (seen.has(parsed.href)) continue
      seen.add(parsed.href)
    } catch {
      continue
    }
    const article = {
      url,
      title: typeof item.title === "string" ? item.title : "",
      description: typeof item.description === "string" ? item.description : "",
      published: typeof item.published === "string" ? item.published : "",
      citation: typeof item.citation === "string" ? item.citation : "",
    }
    const match = publication(parsed, article)
    if (match) {
      const previous = publications.get(match.key)
      if (previous && previous.priority >= match.priority) continue
      const index = previous?.index ?? items.length
      publications.set(match.key, { index, priority: match.priority })
      items[index] = { ...article, citation: match.citation ?? article.citation }
    } else items.push(article)
  }
  return items
}

export function previewCopy(item: RouteItem) {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim()
  const original = clean(item.title)
  const citation = clean(item.citation || "")
  const title = citation && original.endsWith(citation) ? original.slice(0, -citation.length).trim() : original
  const description = clean(item.description)
  const repeats = [original, title, citation].some(text => text.toLowerCase() === description.toLowerCase())
  return { title: title || "Open the original story", citation, description: repeats ? "" : description }
}
