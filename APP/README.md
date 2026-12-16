# 日常之間・個人工作與生活
公開版保留原有介面、計劃、備忘、記帳、日記、運動、遊戲紀錄及統計。資料預設為空白，保存在目前瀏覽器的 IndexedDB，不需私人主機或登入。不同瀏覽器不會同步；同一瀏覽器設定檔的使用者共用資料，請定期匯出 JSON 備份。

## 部署
將本資料夾內容提交至 `chen0609oao/Personal-APP` 的 main 分支。在 Settings → Pages → Source 選擇 GitHub Actions，執行 Deploy Pages 工作流程。

## 開發
Node.js 24，`npm ci`，`npm run dev`。`npm run build` 產生 dist。

此轉換尚未完成建置與瀏覽器驗證，請先確認 Actions 建置成功，再測試新增、編輯、刪除、重新整理及備份還原。
