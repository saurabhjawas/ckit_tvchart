export function getActiveWatchlist(watchlistState) {
  return (
    watchlistState.watchlists.find(w => w.id === watchlistState.active_id) ||
    watchlistState.watchlists[0] ||
    null
  );
}