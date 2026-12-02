# AI và chatbot JourniTrip

Website gọi `POST /ai/chat` hoặc `POST /ai/chat/image` của NestJS. Python không quyết định giá bán hoặc điều kiện voucher trong luồng này.

## Luồng chính

1. Web gửi câu hỏi, tối đa 4 câu trước đó, danh sách tour gần nhất, tour đang chọn và `context` đã nhận từ backend.
2. NestJS xác thực đầu vào. Chào hỏi và thao tác nhanh từ thẻ tour có thể xử lý trực tiếp.
3. `/internal/interpret` của FastAPI trả `TourIntent` theo schema; NestJS kiểm tra lại bằng Zod.
4. NestJS đọc các lịch hợp lệ theo trang 100 bản ghi, kiểm tra hạn nhận khách/số chỗ và xếp hạng lịch phù hợp nhất của từng tour.
5. Giá, khuyến mãi và voucher dùng các service nghiệp vụ của backend. Giá trẻ em/em bé chưa công bố luôn được ghi rõ là tạm tính; chưa áp mã trên tổng giá còn thiếu.

Ngân sách mỗi người như “cỡ 10tr”, “khoảng 10 triệu” hoặc “có tour nào 10tr không” được tìm trong khoảng ±2,5 triệu, gồm cả hai đầu mút, rồi ưu tiên giá gần mức khách nêu nhất. Ví dụ 10 triệu tìm từ 7,5 đến 12,5 triệu. Yêu cầu “dưới/tối đa” và “đúng/chính xác” vẫn giữ giới hạn tương ứng; không nới ngân sách tổng của nhóm.

Ảnh đi qua `/internal/vision/recognize`. Ngân sách, ngày đi, thời lượng và số khách trong chú thích ảnh được áp dụng bằng cùng bộ lọc với tìm kiếm văn bản. Khi không có tour tham quan đúng địa danh nhưng có tour cùng khu vực, câu trả lời nêu rõ đó là phương án thay thế.

## Prompt và contracts

- `app/modules/chatbot/prompts.py`: nơi duy nhất định nghĩa prompt chatbot. `CHATBOT_RULES` chứa quy tắc chung; `INTENT_SYSTEM_PROMPT` phân tích JSON; `RESPONSE_SYSTEM_PROMPT` dành cho câu trả lời RAG tương thích. Hai prompt có nhiệm vụ khác nhau và không lặp trong `main.py`.
- `app/modules/chatbot/schemas.py`: schema Python cho yêu cầu phân tích và `TourIntent`.
- `app/modules/chatbot/intent_service.py`: chuẩn bị ngày Việt Nam/ngữ cảnh và gọi mô hình.
- `app/api/chatbot_internal_routes.py`: route nội bộ, kiểm tra token, giới hạn đồng thời và xử lý lỗi.
- `packages/shared/src/chat/ai-contracts.ts`: contracts web/API và schema Zod tương ứng.
- `app/clients/openai_client.py`: HTTP client dùng lại kết nối, chuẩn hóa URL, parse/validate JSON và che chi tiết lỗi upstream.

`context_mode` có ba giá trị: `new` bắt đầu yêu cầu mới; `refine` sửa bộ lọc tìm kiếm; `followup` hỏi tiếp hoặc sửa số khách của tour/nhóm đang chọn. Không gửi giá hay quyền dùng voucher trong context: backend luôn đọc và kiểm tra lại dữ liệu hiện tại. `recentTours` giữ thứ tự danh sách khi khách chọn bằng số. `nextAction=party` yêu cầu bổ sung số khách.

Yêu cầu tìm kiếm mới có nội dung đầy đủ được gửi sang AI không kèm lịch sử/bộ lọc/lựa chọn cũ. Các câu hỏi loại tour đơn giản như “tour nước ngoài có ko”, “z có tour nước ngoài ko”, “có tour trong nước không” được xử lý trực tiếp từ catalog với bộ lọc mới, không gọi mô hình. Vì vậy hỏi lại loại tour mà không nhắc giá sẽ bỏ mức giá trước đó; “cùng ngân sách đó” hoặc “tháng sau thì sao” vẫn giữ ngữ cảnh để bổ sung bộ lọc.

Web giữ tối đa 40 lượt trong `sessionStorage`, tách theo tài khoản và phiên khách. Đổi tài khoản hoặc bấm icon làm mới cạnh nút thu nhỏ sẽ bắt đầu cuộc trò chuyện mới và hủy request đang chạy; ảnh preview được giải phóng khi không còn dùng. Định dạng đậm được render bằng React, không thực thi HTML do mô hình trả về. Bộ chọn hình thức tư vấn trên tiêu đề chuyển giữa AI và chat nhân viên.

## Cấu hình

Dùng `.env` ở gốc repository:

| Biến | Mục đích |
| --- | --- |
| `AI_SERVICE_URL` | Địa chỉ FastAPI để NestJS gọi, ví dụ `http://127.0.0.1:8000` |
| `AI_SERVICE_TOKEN` | Token riêng dùng chung giữa hai dịch vụ; không dùng tiền tố `NEXT_PUBLIC_` |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_CHAT_MODEL` | Provider tương thích OpenAI |
| `AI_MAX_CONCURRENT_REQUESTS` | Số tác vụ AI đồng thời mỗi process, mặc định 8 |
| `OPENAI_EMBEDDING_MODEL`, `AI_INDEX_TTL_SECONDS` | Mô hình embedding và thời gian làm mới index RAG, mặc định 300 giây |

Phân tích ý định có timeout 40 giây, NestJS chờ tối đa 50 giây. Web chờ tối đa 55 giây cho câu hỏi văn bản và 90 giây cho ảnh kèm phân tích bộ lọc. Token nội bộ sai/thiếu trả 401; đầy công suất trả 429; lỗi provider/JSON trả thông báo 503 chung, không đưa nội dung lỗi upstream ra khách.

## Nhánh RAG tương thích

`POST /api/chat` vẫn được giữ cho caller cũ, được đánh dấu deprecated và yêu cầu `Authorization: Bearer <AI_SERVICE_TOKEN>`. Website hiện dùng luồng NestJS phía trên. Không nối frontend mới trực tiếp vào route này vì nghiệp vụ tài khoản/voucher thuộc NestJS.

Nhánh tương thích dùng prompt cùng module, lọc theo số khách/ngày đi/ngân sách trước khi xếp hạng. Khi không có kết quả phù hợp, không tự trả tour khác điều kiện. Cache vector được ghi thay thế qua file tạm và tái sử dụng embedding đã lưu khi xây FAISS; không gọi embedding lại chỉ để nạp cache. FAISS không khả dụng thì dùng tìm kiếm L2 trên vector đã có.

## Kiểm thử

Chạy từ gốc:

```powershell
npm run test:chatbot
npm run typecheck --workspace=api
npm run typecheck --workspace=web
npm run test --workspace=ai
```

Test chatbot dùng dữ liệu giả và mock provider, không cần gọi API AI hoặc database thật. Chúng kiểm tra chuyển yêu cầu mới, bổ sung ngân sách/số khách, chọn tour bằng vị trí, lịch phù hợp ở trang sau, bộ lọc ảnh, giá thiếu, validation, lưu lịch sử, render an toàn và cache embedding. Kiểm thử tích hợp với provider và database triển khai cần cấu hình môi trường thực tế riêng.
