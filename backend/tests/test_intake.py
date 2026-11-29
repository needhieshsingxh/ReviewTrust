import unittest

from backend.intake import marketplace_product, read_csv
from backend.schemas import prepare_reviews


class IntakeTests(unittest.TestCase):
    def test_marketplace_ids(self):
        self.assertEqual(marketplace_product("https://www.amazon.in/example/dp/B08N5WRWNW/?tag=x"),
                         ("Amazon", "B08N5WRWNW"))
        self.assertEqual(marketplace_product("https://www.flipkart.com/example/p/itm12345678?pid=MOB123456789"),
                         ("Flipkart", "MOB123456789"))

    def test_only_supported_https_product_urls(self):
        for url in (
            "https://www.amazon.in.example.com/dp/B08N5WRWNW",
            "https://www.amazon.in@elsewhere.example/dp/B08N5WRWNW",
            "https://www.amazon.in:443/dp/B08N5WRWNW",
            "http://www.amazon.in/dp/B08N5WRWNW",
            "https://127.0.0.1/dp/B08N5WRWNW",
            "https://www.flipkart.com/example/p/itm12345678?pid=MOB123456789&pid=MOB987654321",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                marketplace_product(url)

    def test_csv_preserves_multiline_quoted_content_and_unknown_metadata(self):
        reviews = prepare_reviews(read_csv(
            b'\xef\xbb\xbfreview_text,rating,date,verified_purchase\r\n"Works, including ""quoted""\ntext",4,,\r\n'
        ))
        self.assertEqual(reviews[0]["review_text"], 'Works, including "quoted"\ntext')
        self.assertNotIn("review_date", reviews[0])
        self.assertNotIn("verified_purchase", reviews[0])

    def test_csv_reports_invalid_rating_and_duplicate_ids(self):
        with self.assertRaisesRegex(ValueError, "CSV line 2, rating"):
            read_csv(b"review_text,rating\nWorks,3.4\n")
        with self.assertRaisesRegex(ValueError, "Duplicate review ID"):
            prepare_reviews(read_csv(b"review_id,text,stars\nsame,It works,4\nsame,It broke,2\n"))
