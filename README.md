# 拾弦 · 吉他课件浏览器

从零起步吉他课程资料的本地 / 静态网页浏览器。支持讲义左右并排阅读、课时搜索与筛选、← → 键切换课时、音频试听。

## 本地运行

```bash
npm start        # http://localhost:4173
```

## 部署到 GitHub Pages

课件总计约 366 MB（单文件最大约 8 MB），在 GitHub 仓库（建议 < 1 GB）与 Pages（站点 < 1 GB）限制内，可直接托管。

1. 新建 GitHub 仓库（公开仓库可免费阅读；私有仓库需 GitHub Pro/Team 才能开 Pages），把本目录推送上去：
   ```bash
   git init && git add -A && git commit -m "guitar lesson viewer"
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
2. 仓库 Settings → Pages → Source 选择 **GitHub Actions**。
3. 推送后 `.github/workflows/deploy.yml` 会自动生成课程清单并部署，完成后访问 `https://<用户名>.github.io/<仓库名>/`。

新增/修改课件后，重新 push 即可（工作流会自动重建 `lessons.json`）。本地也可手动运行 `npm run build` 生成清单。

## 注意

- 课件为第三方教学资料，公开发布前请确认版权许可；仅自己使用可考虑私有仓库 + Pro，或用 Cloudflare Pages / Netlify（支持私有仓库免费托管）。
- 页面字体来自 Google Fonts，加载失败时自动回退系统字体，不影响使用。
