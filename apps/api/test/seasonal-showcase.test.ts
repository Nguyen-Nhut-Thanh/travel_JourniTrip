import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { GUARDS_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { BannersService } from "../src/modules/banners/banners.service";
import { BannersAdminController } from "../src/modules/banners/banners-admin.controller";
import { AdminAuthGuard } from "../src/modules/auth/admin.guard";

const payload = { title: "Mùa hè", caption: "Cảm hứng biển xanh", image_urls: ["/summer/2.jpg", "https://example.com/1.webp"] };

function fixture() {
  let record: any = null;
  let writes = 0;
  const service = new BannersService({ seasonal_showcases: {
    findUnique: async ({ where }: any) => { assert.deepEqual(where, { showcase_id: 1 }); return record; },
    upsert: async ({ where, create, update }: any) => {
      assert.deepEqual(where, { showcase_id: 1 });
      record = record ? { ...record, ...update } : create;
      writes += 1;
      return record;
    },
  } } as any, {} as any);
  return { service, writes: () => writes };
}

test("one current theme is created, replaced and returned with image order preserved", async () => {
  const { service, writes } = fixture();
  assert.equal(await service.getSeasonalShowcase(), null);
  await service.saveSeasonalShowcase({ ...payload, title: "  Mùa hè  " });
  assert.deepEqual(await service.getSeasonalShowcase(), { showcase_id: 1, ...payload });
  const next = { title: "Mùa đông", caption: "Tuyết trắng", image_urls: ["/winter.jpg"] };
  assert.deepEqual(await service.saveSeasonalShowcase(next), { showcase_id: 1, ...next });
  assert.deepEqual(await service.getSeasonalShowcase(), { showcase_id: 1, ...next });
  assert.equal(writes(), 2);
});

test("invalid saves never change the current theme", async () => {
  const { service, writes } = fixture();
  await service.saveSeasonalShowcase(payload);
  for (const invalid of [null, {}, { ...payload, title: " " }, { ...payload, title: "a".repeat(256) },
    { ...payload, caption: " " }, { ...payload, caption: "x".repeat(3001) },
    { ...payload, image_urls: [] }, { ...payload, image_urls: Array(12).fill("/photo.jpg") },
    { ...payload, image_urls: [null] }, { ...payload, image_urls: ["javascript:alert(1)"] },
    { ...payload, image_urls: ["//example.com/a.jpg"] }, { ...payload, image_urls: ["/\\example.com/a.jpg"] },
    { ...payload, image_urls: ["https://user:password@example.com/a.jpg"] },
    { ...payload, slug: "old-shape" }, { ...payload, showcase_id: 9 }]) {
    await assert.rejects(service.saveSeasonalShowcase(invalid), BadRequestException);
  }
  assert.equal(writes(), 1);
  assert.deepEqual(await service.getSeasonalShowcase(), { showcase_id: 1, ...payload });
});

test("all admin showcase routes retain the existing admin authorization guard", () => {
  assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, BannersAdminController), [AdminAuthGuard]);
  assert.equal(Reflect.getMetadata(PATH_METADATA, BannersAdminController.prototype.getSeasonalShowcase), "admin/seasonal-showcase");
  assert.equal(Reflect.getMetadata(PATH_METADATA, BannersAdminController.prototype.saveSeasonalShowcase), "admin/seasonal-showcase");
  assert.equal(Reflect.getMetadata(PATH_METADATA, BannersAdminController.prototype.uploadSeasonalShowcase), "admin/seasonal-showcase/upload");
});
