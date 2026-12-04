import React from "react";
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TourComparisonContent } from "@/components/tours/compare/UserTourComparisonContent";
import { parseStoredCompareTours } from "./useTourCompare";
import type { TourCompareResult } from "shared";
import { comparisonFixture } from "./tourCompare.fixture";

Object.assign(globalThis, { React });

const render = (overrides: Partial<TourCompareResult> = {}, differencesOnly = false) => renderToStaticMarkup(
  <TourComparisonContent data={{ ...comparisonFixture, ...overrides }} differencesOnly={differencesOnly} onToggleDifferences={() => {}} />,
);

test("comparison exposes the real price gap, schedule and missing information", () => {
  const html = render();
  assert.match(html, /100\.000/);
  assert.match(html, /Chênh lệch giá/);
  assert.match(html, /Khách sạn Hoa \(3 sao\)/);
  assert.match(html, /Chưa cập nhật/);
  assert.match(html, /10\/12\/2099/);
  assert.match(html, /scheduleId=2/);
  assert.doesNotMatch(html, /Verdict|Key Trade-off|Đánh giá chốt hạ/);
});

test("show-differences mode hides equal rows and retains differences", () => {
  const html = render({}, true);
  const tbody = html.match(/<tbody>([\s\S]*?)<\/tbody>/)![1];
  assert.match(tbody, /Giá người lớn/);
  assert.match(tbody, /Lưu trú/);
  assert.doesNotMatch(tbody, /Di chuyển/);
});

test("catalog-derived guidance is not labeled as AI and model text is escaped", () => {
  const html = render({ verdict: { ...comparisonFixture.verdict, summary: '<script>alert("unsafe")</script>' } });
  assert.match(html, /Theo thông tin tour/);
  assert.doesNotMatch(html, /Nhận xét hỗ trợ bởi AI|<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test("a tour without a current schedule cannot get a booking CTA or a lowest-price badge", () => {
  const tours = comparisonFixture.tours.map((tour, index) => index ? tour : {
    ...tour, price: null, price_basis: "unpublished" as const, bookable: false, booking_link: null, departure_date: null, remaining_seats: null,
  });
  const html = render({ tours });
  assert.match(html, /Chưa có lịch mở bán/);
  assert.match(html, /Cần xác nhận giá/);
  assert.doesNotMatch(html, /booking\?tourId=1|Giá thấp nhất/);
});

test("persisted selection rejects invalid entries, deduplicates and stays within three tours", () => {
  const rows = [{ tour_id: -1, name: "invalid" }, { tour_id: 1, name: "First" }, { tour_id: 1, name: "Duplicate" },
    { tour_id: 2, name: "Second" }, { tour_id: 3, name: "Third" }, { tour_id: 4, name: "Fourth" }];
  assert.deepEqual(parseStoredCompareTours(JSON.stringify(rows)).map(tour => tour.tour_id), [1, 2, 3]);
  assert.deepEqual(parseStoredCompareTours("malformed"), []);
});
