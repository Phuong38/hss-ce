from fastapi import FastAPI

app = FastAPI()

@app.get("/api/items")
async def list_items():
    return []

@app.post("/api/items")
async def create_item():
    return {}
