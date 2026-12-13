#!/usr/bin/env python3
"""HTTP smoke tests for a running MedDrill instance.

Usage: MEDX_BASE_URL=http://localhost:3000 python tests/qa_test.py
"""

import os
import re
import unittest
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import urljoin
from urllib.request import HTTPRedirectHandler, Request, build_opener

BASE_URL = os.environ.get("MEDX_BASE_URL", "http://localhost:3000").rstrip("/")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


OPENER = build_opener(NoRedirect)


class FormParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inputs = []

    def handle_starttag(self, tag, attrs):
        if tag == "input":
            self.inputs.append(dict(attrs))


class MedXSmokeTests(unittest.TestCase):
    def request(self, path, method="GET", body=None):
        data = None if body is None else body.encode("utf-8")
        headers = {"Content-Type": "application/json"} if data else {}
        request = Request(urljoin(f"{BASE_URL}/", path.lstrip("/")), data=data, headers=headers, method=method)
        try:
            return OPENER.open(request, timeout=10)
        except HTTPError as response:
            return response

    def test_homepage_has_title_heading_and_signup_link(self):
        response = self.request("/")
        html = response.read().decode("utf-8", errors="replace")
        self.assertEqual(response.status, 200)
        self.assertRegex(html, re.compile(r"<title[^>]*>.*(?:Med|Drill).*?</title>", re.I | re.S))
        self.assertRegex(html, re.compile(r"<h1\b", re.I))
        self.assertIn('href="/signup"', html)

    def test_login_and_signup_forms_render(self):
        login = self.request("/login")
        self.assertEqual(login.status, 200)
        login_form = FormParser()
        login_form.feed(login.read().decode("utf-8", errors="replace"))
        self.assertIn("email", [field.get("type") for field in login_form.inputs])
        self.assertIn("password", [field.get("type") for field in login_form.inputs])

        signup = self.request("/signup")
        self.assertEqual(signup.status, 200)
        signup_html = signup.read().decode("utf-8", errors="replace")
        self.assertIn("Create your account", signup_html)
        signup_form = FormParser()
        signup_form.feed(signup_html)
        self.assertIn("email", [field.get("type") for field in signup_form.inputs])
        self.assertIn("password", [field.get("type") for field in signup_form.inputs])

    def test_pricing_only_enables_paid_checkout_when_provider_is_configured(self):
        response = self.request("/api/razorpay/create-order")
        self.assertEqual(response.status, 200)
        availability = response.read().decode("utf-8", errors="replace")
        self.assertIn('"available":false', availability)
        self.assertNotIn("RAZORPAY_KEY_SECRET", availability)

        pricing = self.request("/pricing")
        html = pricing.read().decode("utf-8", errors="replace")
        self.assertEqual(pricing.status, 200)
        self.assertIn("Pricing", html)
        self.assertIn("Paid checkout unavailable", html)
        self.assertNotIn("₹1,900", html)
        self.assertNotIn("₹9,000", html)
        self.assertNotRegex(html, re.compile("PayPal", re.I))
        self.assertIn("/terms", html)
        self.assertIn("/support", html)

    def test_public_launch_pages_and_educational_disclaimer_render(self):
        page_links = {
            "/privacy": ("Privacy notice", ("/terms", "/support")),
            "/terms": ("Terms of use", ("/privacy", "/support")),
            "/support": ("Support", ("/privacy", "/terms")),
        }
        for path, (heading, linked_pages) in page_links.items():
            with self.subTest(path=path):
                response = self.request(path)
                self.assertEqual(response.status, 200)
                html = response.read().decode("utf-8", errors="replace")
                self.assertIn(heading, html)
                for linked_page in linked_pages:
                    self.assertIn(f'href="{linked_page}"', html)

        homepage = self.request("/").read().decode("utf-8", errors="replace")
        self.assertIn("Not for diagnosis or treatment", homepage)
        self.assertIn("Privacy", homepage)
        self.assertIn("Terms", homepage)
        self.assertIn("Support", homepage)
        self.assertNotIn("500+ Med Students", homepage)
        self.assertNotIn("No other platform", homepage)

    def test_protected_pages_redirect_unauthenticated_visitors(self):
        for path in ("/dashboard", "/upload", "/qbank", "/flashcards", "/battle", "/leaderboard", "/tutor", "/learn"):
            with self.subTest(path=path):
                response = self.request(path)
                self.assertIn(response.status, (301, 302, 303, 307, 308))
                self.assertIn("/login", response.headers.get("Location", ""))

    def test_ai_debug_endpoint_is_not_public(self):
        response = self.request("/api/debug-ai")
        self.assertIn(response.status, (301, 302, 303, 307, 308, 404))
        if response.status != 404:
            self.assertIn("/login", response.headers.get("Location", ""))
        self.assertNotIn("key", response.read().decode("utf-8", errors="replace").lower())

    def test_payment_order_endpoints_do_not_grant_mock_entitlements(self):
        for path in ("/api/paypal/create-order", "/api/razorpay/create-order"):
            with self.subTest(path=path):
                response = self.request(path, method="POST", body='{"planId":"annual"}')
                self.assertEqual(response.status, 401)
                self.assertNotIn("mock_success", response.read().decode("utf-8", errors="replace"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
