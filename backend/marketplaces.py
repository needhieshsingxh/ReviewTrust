"""Supported product URL sources and their live provider contracts."""

from dataclasses import dataclass


@dataclass(frozen=True)
class MarketplaceAdapter:
    label: str
    scraper: str | None
    units: int
    short_links: tuple[tuple[str, str], ...]


MARKETPLACE_ADAPTERS = {
    "amazon.in": MarketplaceAdapter(
        "Amazon India", "amazon.reviews", 5,
        (("amzn.in", r"/d/[A-Za-z0-9_-]+/?"), ("amzn.to", r"/[A-Za-z0-9_-]+/?")),
    ),
    "flipkart.com": MarketplaceAdapter(
        "Flipkart", "flipkart.product", 1,
        (("dl.flipkart.com", r"/s/[A-Za-z0-9_-]+/?"),),
    ),
    "myntra.com": MarketplaceAdapter("Myntra", None, 0, ()),
    "aliexpress.com": MarketplaceAdapter("AliExpress", "aliexpress.reviews", 1, ()),
}
SHORT_LINKS = {
    host: (site, path)
    for site, adapter in MARKETPLACE_ADAPTERS.items()
    for host, path in adapter.short_links
}
