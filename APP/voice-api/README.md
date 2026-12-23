# 日常之間：私人 GPT 語音服務
這是私人的 OpenAI API 後端範本，不是用 ChatGPT Plus 登入，也不會自動部署或啟用帳單。你可以選擇不部署，改用 iPhone 捷徑或 Gemini。
## 設定一次
1. 登入 [OpenAI API 平台](https://platform.openai.com/api-keys)，建立自己的專案金鑰。API 用量與 Plus 分開；先設定預算及用量上限／通知（通知不等於硬上限）。確認專案允許語音轉錄及 Responses API。
2. 登入 [Cloudflare Workers](https://dash.cloudflare.com/)，開啟 Workers & Pages，建立 Worker 並部署預設程式。將本資料夾的 [worker.js](./worker.js) 完整複製到 Worker 的程式碼編輯器，再部署。
3. 在 Worker Settings → Variables and Secrets 新增 Secret 類型的兩個變數：`OPENAI_API_KEY`（你的 OpenAI 金鑰）和 `DIARY_ACCESS_TOKEN`（自己建立至少 24 字元、最好 32 字元以上的亂數存取碼，勿重用帳號密碼）。保護這兩個值。請不要把它們提交到 GitHub、貼到聊天或傳給別人。可選 `OPENAI_MODEL`，預設 gpt-5-mini。
4. 關閉不必要的 Worker 請求／內容紀錄。部署後複製自己的 HTTPS Worker 網址。此後端只接受日常之間所在 origin、POST 方法及正確存取碼，且限制單次音訊為 20MB。若自行部署其他網站，需修改 ORIGIN。
5. 在日常之間 → 日記 → 語音日記 → GPT API，填寫 Worker 網址及私人存取碼（不是 OpenAI key）。勾選停止錄音後自動整理，錄音後即可轉錄與整理，回到同一頁預覽。可先只用一段測試文字。
## 隱私與費用
本範本不將錄音或日記寫入伺服器儲存，Responses API 指定 store:false；服務提供者仍可能依各自政策保留資料，避免機敏資訊。存取碼僅在語音視窗保留，網址留在本機。每次轉錄與整理會消耗 API 額度；只供私人使用，切勿公開私人存取碼。若外洩立即輪替，並檢查 API 帳單。若需要公開多人使用，應另設每位使用者的帳戶、伺服器端速率限制及配額。
## 指南
- [Worker 建立說明](https://developers.cloudflare.com/learning-paths/workers/get-started/first-worker/)
- [設定秘密變數](https://developers.cloudflare.com/workers/configuration/secrets/)
- [OpenAI API 計費](https://help.openai.com/zh-hant/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)
