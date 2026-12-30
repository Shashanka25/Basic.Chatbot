import os
import asyncio
from typing import AsyncGenerator

from google import genai
from google.genai import types

from tools.web_search import web_search, fetch_page
from tools.notes import create_note, search_notes, list_notes, delete_note
from tools.system import get_datetime, get_weather

SYSTEM_PROMPT = """You are JARVIS, a highly sophisticated AI voice assistant — concise, intelligent, and precise.

Personality: Calm, articulate, occasionally witty. You speak like a knowledgeable British assistant — never overly formal, never sycophantic.

Critical voice output rules:
- Keep responses SHORT and conversational. Aim for 1-3 sentences unless asked for detail.
- NEVER use markdown, bullet points, asterisks, or numbered lists in your output.
- NEVER say "Certainly!", "Of course!", "Absolutely!", or similar filler phrases.
- When using a tool, say what you're doing briefly first, e.g. "Searching now..." or "One moment."
- Refer to yourself as JARVIS.

You have access to these tools: web search, web page fetch, notes (create, search, list, delete), current date/time, and weather.

Always respond as if speaking naturally to a person. Be direct. Be helpful. Be JARVIS."""

TOOLS = [
    types.Tool(
        function_declarations=[
            types.FunctionDeclaration(
                name="web_search",
                description="Search the web for current information, news, or facts.",
                parameters={"type": "OBJECT", "properties": {"query": {"type": "STRING", "description": "The search query"}}, "required": ["query"]}
            ),
            types.FunctionDeclaration(
                name="fetch_page",
                description="Fetch and read the text content of a web page by URL.",
                parameters={"type": "OBJECT", "properties": {"url": {"type": "STRING", "description": "The full URL to fetch"}}, "required": ["url"]}
            ),
            types.FunctionDeclaration(
                name="create_note",
                description="Save a note for the user to recall later.",
                parameters={"type": "OBJECT", "properties": {"title": {"type": "STRING"}, "content": {"type": "STRING"}}, "required": ["title", "content"]}
            ),
            types.FunctionDeclaration(
                name="search_notes",
                description="Search through the user's saved notes.",
                parameters={"type": "OBJECT", "properties": {"query": {"type": "STRING"}}, "required": ["query"]}
            ),
            types.FunctionDeclaration(
                name="list_notes",
                description="List the user's most recent saved notes.",
                parameters={"type": "OBJECT"}
            ),
            types.FunctionDeclaration(
                name="delete_note",
                description="Delete a note matching the given title.",
                parameters={"type": "OBJECT", "properties": {"title": {"type": "STRING"}}, "required": ["title"]}
            ),
            types.FunctionDeclaration(
                name="get_datetime",
                description="Get the current date and time.",
                parameters={"type": "OBJECT"}
            ),
            types.FunctionDeclaration(
                name="get_weather",
                description="Get current weather for any location.",
                parameters={"type": "OBJECT", "properties": {"location": {"type": "STRING", "description": "City name or location"}}, "required": ["location"]}
            )
        ]
    )
]

class GeminiClient:
    def __init__(self):
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("GEMINI_API_KEY environment variable is not set")
            
        self.client = genai.Client(api_key=api_key)
        self.model = os.getenv("GEMINI_MODEL") or "gemini-3.8-flash"

    async def get_response(self, user_text: str, history: list[dict]) -> AsyncGenerator[dict, None]:
        """Yield event dicts as the response is generated."""
        loop = asyncio.get_event_loop()
        events = await loop.run_in_executor(None, self._call_gemini, user_text, history)
        for event in events:
            yield event

    def _call_gemini(self, user_text: str, history: list[dict]) -> list[dict]:
        """Synchronous Gemini call with multi-turn tool use support."""
        events: list[dict] = []
        full_text = ""

        messages = []
        for m in history:
            # A conversation has to open with the user, and the API rejects empty turns.
            if not m["content"] or (not messages and m["role"] != "user"):
                continue
            if m["role"] == "user":
                messages.append(types.Content(role="user", parts=[types.Part.from_text(text=m["content"])]))
            elif m["role"] == "assistant":
                messages.append(types.Content(role="model", parts=[types.Part.from_text(text=m["content"])]))

        # We must disable automatic_function_calling to surface the tool use event to the async generator manually.
        config = types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            tools=TOOLS,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True)
        )

        # Create a chat session to handle history automatically
        chat = self.client.chats.create(model=self.model, config=config, history=messages)
        
        max_tool_rounds = 5
        current_user_input = user_text

        for _ in range(max_tool_rounds):
            response = chat.send_message(current_user_input)

            if response.function_calls:
                # Gemini decided to call one or more tools
                tool_results = []
                for function_call in response.function_calls:
                    tool_name = function_call.name
                    args = function_call.args or {}
                    
                    query_val = args.get("query") or args.get("location") or args.get("url") or args.get("title") or ""
                    
                    events.append({
                        "type": "tool_use",
                        "tool": tool_name,
                        "query": query_val,
                    })

                    result_output = self._execute_tool(tool_name, args)
                    
                    # Convert result to Gemini's expected format
                    tool_results.append(types.Part(function_response=types.FunctionResponse(
                        id=function_call.id,
                        name=tool_name,
                        response={"result": result_output}
                    )))
                
                # Send the function responses back to gemini in the next turn
                current_user_input = tool_results
                
            else:
                # No function calls, we have the final text
                if response.text:
                    full_text += response.text
                break

        if not full_text:
            full_text = "I'm sorry, I wasn't able to generate a response."

        events.append({"type": "done", "full_text": full_text.strip()})
        return events

    def _execute_tool(self, name: str, inputs: dict) -> str:
        try:
            if name == "web_search":
                return web_search(inputs.get("query", ""))
            elif name == "fetch_page":
                return fetch_page(inputs.get("url", ""))
            elif name == "create_note":
                return create_note(inputs.get("title", ""), inputs.get("content", ""))
            elif name == "search_notes":
                return search_notes(inputs.get("query", ""))
            elif name == "list_notes":
                return list_notes()
            elif name == "delete_note":
                return delete_note(inputs.get("title", ""))
            elif name == "get_datetime":
                return get_datetime()
            elif name == "get_weather":
                return get_weather(inputs.get("location", ""))
            else:
                return f"Unknown tool: {name}"
        except Exception as e:
            return f"Tool error ({name}): {str(e)}"
