import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RfpStatusBadge } from "../src/components/rfps/RfpStatusBadge";
import { RFP_STATUSES } from "../src/lib/rfps/types";

test("all five statuses have their own fill or outline and visible label", () => {
  const styles = RFP_STATUSES.map((status) => {
    const html = renderToStaticMarkup(<RfpStatusBadge status={status} />);
    assert.ok(html.includes(`>${status}</span>`));
    if (status === "Open for proposals") assert.match(html, /bg-accent-deep text-white/);
    if (status === "Final comment") assert.match(html, /border-accent-deep text-accent-deep/);
    if (status === "Accepted") assert.match(html, /bg-ink text-white/);
    if (status === "Closed") assert.match(html, /border-dashed/);
    return html.match(/class="([^"]+)"/)?.[1];
  });
  assert.equal(new Set(styles).size, RFP_STATUSES.length);
});

test("starter drafts use the existing badge and later statuses have their usual labels", () => {
  assert.match(renderToStaticMarkup(<RfpStatusBadge status="Draft" starter />), />Starter draft</);
  assert.match(renderToStaticMarkup(<RfpStatusBadge status="Accepted" starter />), />Accepted</);
});
