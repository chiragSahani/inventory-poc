import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { createIssueRequest } from "../services/issue-request.service.js";
import type { Role } from "../types/auth.types.js";

const adminId = new Types.ObjectId().toHexString();
const as = async (role: Role, id: string): Promise<string> => `Bearer ${await signToken(id, role)}`;

async function requestMadeBy(userId: string, channel?: "counter" | "whatsapp"): Promise<string> {
  await Part.create({ _id: "P-1", name: "Bearing", criticality: "Vital" });
  await StockMove.create({ sku: "P-1", qty: 10, type: "receive" });
  const made = await createIssueRequest({ sku: "P-1", qty: 1, via: "app", requestedBy: userId, channel });
  return made.id;
}

describe("a request made through the service (the WhatsApp path later)", () => {
  it("should default to the counter channel and keep whatsapp when given", async () => {
    const id = await requestMadeBy(adminId, "whatsapp");
    expect((await IssueRequest.findById(id))?.channel).toBe("whatsapp");
    await IssueRequest.deleteMany({});
    await StockMove.deleteMany({});
    await Part.deleteMany({});
    const other = await requestMadeBy(adminId);
    expect((await IssueRequest.findById(other))?.channel).toBe("counter");
  });
});

describe("voting on your own request", () => {
  it("should refuse the decision route when the voter made the request", async () => {
    const id = await requestMadeBy(adminId);
    const res = await request(app)
      .post(`/api/issue-requests/${id}/decision`)
      .set("Authorization", await as("admin", adminId))
      .send({ approve: true });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe("You can't approve or decline a request you made.");
    expect((await IssueRequest.findById(id))?.approvals).toHaveLength(0);
  });

  it("should refuse approve and decline on the dashboard routes too", async () => {
    const id = await requestMadeBy(adminId);
    const token = await as("admin", adminId);
    expect((await request(app).post(`/api/requests/${id}/approve`).set("Authorization", token).send({})).status).toBe(403);
    expect((await request(app).post(`/api/requests/${id}/decline`).set("Authorization", token).send({})).status).toBe(403);
    expect((await IssueRequest.findById(id))?.status).toBe("pending");
  });

  it("should still let someone else vote", async () => {
    const id = await requestMadeBy(adminId);
    const res = await request(app)
      .post(`/api/issue-requests/${id}/decision`)
      .set("Authorization", await as("manager", new Types.ObjectId().toHexString()))
      .send({ approve: true });
    expect(res.status).toBe(200);
  });
});
