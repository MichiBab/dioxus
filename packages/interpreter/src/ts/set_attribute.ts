// A unified interface for setting attributes on a node

// What a text field reported to the host in its `input` events (desktop and mobile, see
// `handleEvent` in native.ts), oldest first, kept on the node (`dxReportedValues`). The host
// answers each report with "set value to X" a render later; a correcting keyboard replaces a
// word in several quick steps, so the answer to an earlier step can arrive after a later one
// and must not overwrite it.
type ReportedValue = { value: string; at: number };

// An answer arrives within milliseconds; a field with `oninput` and no bound value never
// gets one. These bounds keep its list from going stale.
const REPORTED_VALUES_KEPT = 16;
const REPORTED_VALUE_LIFETIME_MS = 2000;

// Remember the text a field reports to the host in an `input` event. Only text fields keep
// a list: a textarea, or an input other than a checkbox, radio button or file picker.
export function rememberReportedValue(node: EventTarget, value: string) {
  if (!isTextField(node)) {
    return;
  }
  const field = node as any;
  const reported: ReportedValue[] =
    reportedValues(field) ?? (field.dxReportedValues = []);
  reported.push({ value, at: performance.now() });
  if (reported.length > REPORTED_VALUES_KEPT) {
    reported.splice(0, reported.length - REPORTED_VALUES_KEPT);
  }
}

function isTextField(node: any): boolean {
  switch (node.tagName) {
    case "TEXTAREA":
      return true;
    case "INPUT":
      return (
        node.type !== "checkbox" && node.type !== "radio" && node.type !== "file"
      );
    default:
      return false;
  }
}

// The node's reports without the expired ones, or undefined for a node that keeps none.
function reportedValues(node: any): ReportedValue[] | undefined {
  const reported: ReportedValue[] | undefined = node.dxReportedValues;
  if (reported !== undefined) {
    const now = performance.now();
    let expired = 0;
    while (
      expired < reported.length &&
      now - reported[expired].at > REPORTED_VALUE_LIFETIME_MS
    ) {
      expired++;
    }
    reported.splice(0, expired);
  }
  return reported;
}

// Whether "set value" only answers a report the field has moved on from: the reports up to
// the answered one (the last match) are done, and newer ones remain. A text the field never
// reported is the app's own (cleared after sending, corrected, cut) and ends the list.
function answersOutdatedReport(node: HTMLElement, value: string): boolean {
  const reported = reportedValues(node);
  if (reported === undefined) {
    return false;
  }
  let answered = reported.length - 1;
  while (answered >= 0 && reported[answered].value !== value) {
    answered--;
  }
  if (answered < 0) {
    reported.length = 0;
    return false;
  }
  reported.splice(0, answered + 1);
  return reported.length > 0;
}

// this function should try and stay fast, if possible
export function setAttributeInner(
  node: HTMLElement,
  field: string,
  value: string,
  ns: string
) {
  // we support a single namespace by default: style
  if (ns === "style") {
    node.style.setProperty(field, value);
    return;
  }

  // If there's a namespace, use setAttributeNS (svg, mathml, etc.)
  if (!!ns) {
    node.setAttributeNS(ns, field, value);
    return;
  }

  // A few attributes are need to be set with either boolean values or require some sort of translation
  switch (field) {
    case "value":
      // If this is a option element, set the attribute normally
      if (node.tagName === "OPTION") {
        setAttributeDefault(node, field, value);
      } else if (!answersOutdatedReport(node, value)) {
        // Otherwise, set the property if it has changed, unless it answers what the
        // field reported before its newer text
        // @ts-ignore
        if (node.value !== value) {
          // @ts-ignore
          node.value = value;
        }
      }
      break;

    case "initial_value":
      // @ts-ignore
      node.defaultValue = value;
      break;

    case "checked":
      // @ts-ignore
      node.checked = truthy(value);
      break;

    case "initial_checked":
      // @ts-ignore
      node.defaultChecked = truthy(value);
      break;

    case "selected":
      // @ts-ignore
      node.selected = truthy(value);
      break;

    case "initial_selected":
      // @ts-ignore
      node.defaultSelected = truthy(value);
      break;

    case "dangerous_inner_html":
      node.innerHTML = value;
      break;

    case "style":
      // Save the existing styles
      const existingStyles: Record<string, string> = {};

      for (let i = 0; i < node.style.length; i++) {
        const prop = node.style[i];
        existingStyles[prop] = node.style.getPropertyValue(prop);
      }
      // Override all styles
      node.setAttribute(field, value);
      // Restore the old styles
      for (const prop in existingStyles) {
        // If it wasn't overridden, restore it
        if (!node.style.getPropertyValue(prop)) {
          node.style.setProperty(prop, existingStyles[prop]);
        }
      }
      break;

    case "multiple":
      setAttributeDefault(node, field, value);
      // reset the selected value whenever multiple changes
      // @ts-ignore
      if (node.options !== null && node.options !== undefined) {
        // @ts-ignore
        let options = node.options;
        for (const option of options) {
          option.selected = option.defaultSelected;
        }
      }
      break;

    default:
      setAttributeDefault(node, field, value);
  }
}

function setAttributeDefault(node: HTMLElement, field: string, value: string) {
  // The presence of a an attribute is enough to set it to true, provided the value is being set to a truthy value
  // Again, kinda ugly and would prefer this logic to be baked into dioxus-html at compile time
  // https://github.com/facebook/react/blob/8b88ac2592c5f555f315f9440cbb665dd1e7457a/packages/react-dom/src/shared/DOMProperty.js#L352-L364
  if (!truthy(value) && isBoolAttr(field)) {
    node.removeAttribute(field);
  } else {
    node.setAttribute(field, value);
  }
}

function truthy(val: string | boolean) {
  return val === "true" || val === true;
}

function isBoolAttr(field: string): boolean {
  switch (field) {
    case "allowfullscreen":
    case "allowpaymentrequest":
    case "async":
    case "autofocus":
    case "autoplay":
    case "checked":
    case "controls":
    case "default":
    case "defer":
    case "disabled":
    case "formnovalidate":
    case "hidden":
    case "ismap":
    case "itemscope":
    case "loop":
    case "multiple":
    case "muted":
    case "nomodule":
    case "novalidate":
    case "open":
    case "playsinline":
    case "readonly":
    case "required":
    case "reversed":
    case "selected":
    case "truespeed":
    case "webkitdirectory":
      return true;
    default:
      return false;
  }
}
