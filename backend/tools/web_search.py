from duckduckgo_search import DDGS


def web_search(query: str) -> str:
    """Search the web using DuckDuckGo and return formatted results."""
    try:
        with DDGS() as ddgs:
            results = list(ddgs.text(query, max_results=5))

        if not results:
            return f"No results found for: {query}"

        output = f"Web search results for '{query}':\n\n"
        for i, r in enumerate(results[:5], 1):
            title = r.get("title", "No title")
            body = r.get("body", "No description")
            href = r.get("href", "")
            output += f"{i}. {title}\n{body}\nSource: {href}\n\n"

        return output.strip()

    except Exception as e:
        return f"Web search failed: {str(e)}"


def fetch_page(url: str) -> str:
    """Fetch and extract text content from a URL."""
    try:
        import httpx
        from html.parser import HTMLParser

        class TextExtractor(HTMLParser):
            def __init__(self):
                super().__init__()
                self.text = []
                self.skip_tags = {"script", "style", "head", "nav", "footer"}
                self.current_skip = 0

            def handle_starttag(self, tag, attrs):
                if tag in self.skip_tags:
                    self.current_skip += 1

            def handle_endtag(self, tag):
                if tag in self.skip_tags:
                    self.current_skip = max(0, self.current_skip - 1)

            def handle_data(self, data):
                if self.current_skip == 0 and data.strip():
                    self.text.append(data.strip())

        with httpx.Client(timeout=15, follow_redirects=True) as client:
            response = client.get(url, headers={"User-Agent": "JARVIS/1.0"})
            response.raise_for_status()

        extractor = TextExtractor()
        extractor.feed(response.text)
        text = " ".join(extractor.text)

        # Truncate to reasonable length
        return text[:3000] + ("..." if len(text) > 3000 else "")

    except Exception as e:
        return f"Could not fetch page: {str(e)}"
