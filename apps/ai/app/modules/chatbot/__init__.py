"""Chatbot prompts, contracts and interpretation; retrieval loads only when used."""


async def run_advanced_rag(db, request):
    # Keep the compatibility export without loading FAISS for intent-only requests.
    from app.modules.chatbot.rag_service import run_advanced_rag as run
    return await run(db, request)


__all__ = ["run_advanced_rag"]

