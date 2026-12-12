export function renderStockNameOverlay({
  stockFullNameEl,
  eyeIconOpen,
  eyeIconClosed,
  currentStockName,
  currentSymbol,
  isStockNameVisible,
}) {
  stockFullNameEl.textContent = currentStockName || currentSymbol;
  stockFullNameEl.classList.toggle("hidden-name", !isStockNameVisible);
  eyeIconOpen.style.display = isStockNameVisible ? "block" : "none";
  eyeIconClosed.style.display = isStockNameVisible ? "none" : "block";
}