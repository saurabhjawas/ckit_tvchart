from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from services.market_data import BASE_DIR
from app.api.routes import (
    charts,
    config,
    drawings,
    indicators,
    symbols,
    watchlists,
)

app = FastAPI()
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")

for router in (
    config.router,
    watchlists.router,
    drawings.router,
    symbols.router,
    indicators.router,
    charts.router,
):
    app.include_router(router)


@app.get("/")
def serve_ui():
    from fastapi.responses import FileResponse
    return FileResponse(BASE_DIR / "static" / "index.html")
