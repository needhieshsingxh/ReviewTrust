const MARKETPLACES = new Map([
  ["amazon.in", { name: "Amazon India", site: "amazon.in" }],
  ["flipkart.com", { name: "Flipkart", site: "flipkart.com" }],
  ["aliexpress.com", { name: "AliExpress", site: "aliexpress.com" }],
  ["walmart.com", { name: "Walmart", site: "walmart.com" }],
  ["target.com", { name: "Target", site: "target.com" }],
  ["wayfair.com", { name: "Wayfair", site: "wayfair.com" }],
  ["meesho.com", { name: "Meesho", site: "meesho.com" }],
  ["nykaa.com", { name: "Nykaa", site: "nykaa.com" }],
]);

const SHORT_HOSTS = new Map([
  ["amzn.in", "amazon.in"],
  ["amzn.to", "amazon.in"],
  ["dl.flipkart.com", "flipkart.com"],
  ["walmrt.us", "walmart.com"],
  ["s.click.aliexpress.com", "aliexpress.com"],
]);

function isProductPath(product) {
  const { site, url } = product;
  const parsed = new URL(url);
  if (site === "amazon.in") {
    return /^\/(?:[A-Za-z0-9._%~-]+\/)?(?:dp|gp\/product|gp\/aw\/d|product-reviews)\/[A-Za-z0-9]{10}(?:\/[^/]+)*\/?$/.test(parsed.pathname);
  }
  if (site === "flipkart.com") {
    const pids = parsed.searchParams.getAll("pid");
    return /^\/(?:[A-Za-z0-9._%~-]+\/)?(?:p|product-reviews)\/itm[A-Za-z0-9]{5,29}\/?$/.test(parsed.pathname)
      && pids.length <= 1 && (!pids.length || /^[A-Za-z0-9]{8,32}$/.test(pids[0]));
  }
  if (site === "aliexpress.com") {
    return /^\/item\/[0-9]{8,20}\.html\/?$/.test(parsed.pathname);
  }
  if (site === "walmart.com") {
    return /^\/ip\/(?:[A-Za-z0-9._%~-]+\/)?[0-9]{1,20}\/?$/.test(parsed.pathname);
  }
  if (site === "target.com") {
    const preselect = parsed.searchParams.getAll("preselect");
    return /^\/p\/(?:[A-Za-z0-9._%~-]+\/)?-\/A-[0-9]{4,12}\/?$/.test(parsed.pathname)
      && preselect.length <= 1 && (!preselect.length || /^[0-9]{4,12}$/.test(preselect[0]));
  }
  if (site === "wayfair.com") {
    const piid = parsed.searchParams.getAll("piid");
    return /^\/(?:[A-Za-z0-9_-]+\/)+pdp\/[A-Za-z0-9._%~-]+-[a-zA-Z]{1,6}[0-9]{4,15}\.html\/?$/.test(parsed.pathname)
      && piid.length <= 1 && (!piid.length || /^[0-9]{1,20}$/.test(piid[0]));
  }
  if (site === "meesho.com") {
    return /^\/[A-Za-z0-9._%~-]+\/p\/[A-Za-z0-9]{4,16}\/?$/.test(parsed.pathname);
  }
  if (site === "nykaa.com") {
    const sku = parsed.searchParams.getAll("skuId");
    return /^\/(?:[A-Za-z0-9._%~-]+\/)?p\/[0-9]{4,16}\/?$/.test(parsed.pathname)
      && sku.length <= 1 && (!sku.length || /^[0-9]{1,20}$/.test(sku[0]));
  }
  return false;
}

export function detectProduct(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { supportedHost: false, validProductPath: false, name: null, site: null };
  }

  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    return { supportedHost: false, validProductPath: false, name: null, site: null };
  }

  const hostname = url.hostname.toLowerCase();
  const shortSite = SHORT_HOSTS.get(hostname);
  const candidateSite = shortSite || hostname.replace(/^www\./, "");
  const match = MARKETPLACES.get(candidateSite);
  if (!match) {
    return { supportedHost: false, validProductPath: false, name: null, site: null };
  }
  if (shortSite) {
    return { supportedHost: true, validProductPath: true, ...MARKETPLACES.get(shortSite), shortLink: true };
  }

  const product = { site: match.site, url: url.href };
  return {
    supportedHost: true,
    validProductPath: isProductPath(product),
    name: match.name,
    site: match.site,
    shortLink: false,
  };
}

export const supportedMarketplaces = Object.freeze([...MARKETPLACES.values()]);
