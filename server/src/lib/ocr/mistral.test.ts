import { describe, expect, it } from "vitest";

import { mistralToMarkdown } from "./mistral.js";

const reply = (body: unknown, status = 200): typeof fetch => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
const pdf = { data: Buffer.from("%PDF"), type: "application/pdf", name: "a.pdf" };

describe("mistralToMarkdown", () => {
  it("should join the text of every page", async () => {
    const text = await mistralToMarkdown(pdf, reply({ pages: [{ markdown: "page one" }, { markdown: "page two" }] }));
    expect(text).toBe("page one\n\npage two");
  });

  it("should send a photo as an image and a PDF as a document", async () => {
    const sent: { document: { type: string } }[] = [];
    const spy = (async (_u: unknown, init: RequestInit) => (sent.push(JSON.parse(String(init.body))), new Response(JSON.stringify({ pages: [{ markdown: "x" }] })))) as typeof fetch;
    await mistralToMarkdown(pdf, spy);
    await mistralToMarkdown({ ...pdf, type: "image/jpeg", name: "a.jpg" }, spy);
    expect(sent.map((s) => s.document.type)).toEqual(["document_url", "image_url"]);
  });

  it("should fail clearly when the service refuses or sends nothing", async () => {
    await expect(mistralToMarkdown(pdf, reply({}, 401))).rejects.toThrow("answered 401");
    await expect(mistralToMarkdown(pdf, reply({ pages: [] }))).rejects.toThrow("no text");
  });
});
