import { escapeHtml } from "../core/utils.js";

export function renderParamControl(indId, pKey, pCfg, defaultOverride = undefined) {
  const labelText = escapeHtml(pCfg.label || pKey);
  const safeIndId = escapeHtml(indId);
  const safePKey = escapeHtml(pKey);
  const effectiveVal = defaultOverride !== undefined ? defaultOverride : pCfg.default;

  if (pCfg.type === "bool") {
    const checked = effectiveVal ? "checked" : "";
    return `
      <div class="param-row">
        <label>${labelText}</label>
        <input type="checkbox" ${checked}
               data-ind="${safeIndId}" data-param="${safePKey}" data-dtype="bool" class="ind-param" />
      </div>`;
  }

  if (pCfg.type === "select") {
    const optionsHtml = (pCfg.options || [])
      .map(opt => {
        const val = typeof opt === "object" ? opt.value : opt;
        const lbl = typeof opt === "object" ? opt.label : opt;
        const selected = String(val) === String(effectiveVal) ? "selected" : "";
        return `<option value="${escapeHtml(val)}" ${selected}>${escapeHtml(lbl)}</option>`;
      })
      .join("");

    return `
      <div class="param-row">
        <label>${labelText}</label>
        <select data-ind="${safeIndId}" data-param="${safePKey}" data-dtype="select" class="ind-param">
          ${optionsHtml}
        </select>
      </div>`;
  }

  return `
    <div class="param-row">
      <label>${labelText}</label>
      <input type="number"
             value="${escapeHtml(effectiveVal)}"
             min="${escapeHtml(pCfg.min ?? '')}" max="${escapeHtml(pCfg.max ?? '')}"
             data-ind="${safeIndId}" data-param="${safePKey}" data-dtype="int" class="ind-param" />
    </div>`;
}