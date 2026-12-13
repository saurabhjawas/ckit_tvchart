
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

export function renderStyleBlock(indId, subId, titleLabel, def, uidSuffix) {
  const safeIndId = escapeHtml(indId);
  const safeSubId = escapeHtml(subId);
  const safeUid = escapeHtml(uidSuffix);
  const defColor = escapeHtml(def.color || "#2962FF");
  const defOpacity = Number(def.opacity ?? 100);
  const defWidth = Number(def.lineWidth || 2);
  const defStyle = Number(def.lineStyle ?? 0);

  return `
    ${titleLabel ? `<div class="sub-label">${escapeHtml(titleLabel)}</div>` : ""}
    <div class="param-row">
      <label>Color</label>
      <input type="color" value="${defColor}" data-ind="${safeIndId}" data-sub="${safeSubId}" data-prop="color" class="ind-style" />
    </div>
    <div class="param-row">
      <label>Opacity</label>
      <div class="range-wrap">
        <input type="range" min="5" max="100" step="5" value="${defOpacity}"
               data-ind="${safeIndId}" data-sub="${safeSubId}" data-uid="${safeUid}" data-prop="opacity" class="ind-style" />
        <span class="range-val" id="op-val-${safeUid}">${defOpacity}%</span>
      </div>
    </div>
    <div class="param-row">
      <label>Thickness</label>
      <select data-ind="${safeIndId}" data-sub="${safeSubId}" data-prop="lineWidth" class="ind-style">
        <option value="1" ${defWidth === 1 ? "selected" : ""}>1 px (Thin)</option>
        <option value="2" ${defWidth === 2 ? "selected" : ""}>2 px (Normal)</option>
        <option value="3" ${defWidth === 3 ? "selected" : ""}>3 px (Thick)</option>
        <option value="4" ${defWidth === 4 ? "selected" : ""}>4 px (Extra Thick)</option>
      </select>
    </div>
    <div class="param-row">
      <label>Line Type</label>
      <select data-ind="${safeIndId}" data-sub="${safeSubId}" data-prop="lineStyle" class="ind-style">
        <option value="0" ${defStyle === 0 ? "selected" : ""}>Solid</option>
        <option value="2" ${defStyle === 2 ? "selected" : ""}>Dashed</option>
        <option value="1" ${defStyle === 1 ? "selected" : ""}>Dotted</option>
      </select>
    </div>
  `;
}

export function resetIndicatorControls(card, meta, config = {}) {
  const params = config.params || {};

  card.querySelectorAll(".ind-param").forEach(input => {
    const key = input.dataset.param;
    const defaultValue = Object.prototype.hasOwnProperty.call(params, key)
      ? params[key]
      : meta.params?.[key]?.default;

    if (defaultValue === undefined) return;

    if (input.dataset.dtype === "bool") {
      input.checked = Boolean(defaultValue);
    } else {
      input.value = String(defaultValue);
    }
  });

  card.querySelector(".ind-toggle").checked =
    typeof config.enabled === "boolean"
      ? config.enabled
      : Boolean(meta.default_enabled);

  card.querySelectorAll(".ind-style").forEach(input => {
    const subId = input.dataset.sub;
    const prop = input.dataset.prop;

    let defaults;

    if (subId === "default") {
      defaults = {
        ...(meta.default_style || {}),
        ...(config.style || {}),
      };
    } else {
      defaults = {
        ...(meta.series_defaults?.[subId] || {}),
        ...(config.series_style?.[subId] || {}),
      };
    }

    if (defaults[prop] === undefined) return;

    input.value = String(defaults[prop]);

    if (prop === "opacity") {
      const badge = document.getElementById(`op-val-${input.dataset.uid}`);
      if (badge) badge.textContent = `${defaults[prop]}%`;
    }
  });
}
