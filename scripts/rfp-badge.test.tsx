import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RfpStatusBadge } from "../src/components/rfps/RfpStatusBadge";
import { RFP_STATUSES } from "../src/lib/rfps/types";

test("all four statuses have distinct monochrome badges with visible labels", () => {
  const styles = RFP_STATUSES.map((status) => {
    const html = renderToStaticMarkup(<RfpStatusBadge status={status} />);
    assert.ok(html.includes(`>${status}</span>`));
    if (status === "Final comment period") assert.match(html, /bg-ink/);
    return html.match(/class="([^"]+)"/)?.[1];
  });
  assert.equal(new Set(styles).size, RFP_STATUSES.length);
});

test("starter drafts use the existing badge and later statuses have their usual labels", () => {
  assert.match(renderToStaticMarkup(<RfpStatusBadge status="Draft" starter />), />Starter draft</);
  assert.match(renderToStaticMarkup(<RfpStatusBadge status="Accepted" starter />), />Accepted</);
});
