# 在线部署

这个项目是纯静态网页，所有图片都在浏览器本地处理，不需要后端服务器。适合部署到 GitHub Pages、Netlify 或 Cloudflare Pages。

## GitHub Pages

1. 将仓库推到 GitHub。
2. 打开 GitHub 仓库的 `Settings` -> `Pages`。
3. `Build and deployment` 选择：
   - Source: `Deploy from a branch`
   - Branch: `main` 或你的当前分支
   - Folder: `/ (root)`
4. 保存后等待部署完成。

部署完成后，访问 GitHub Pages 给出的 URL，例如：

```text
https://<你的用户名>.github.io/<仓库名>/
```

## Netlify

1. 新建站点，选择从 Git 仓库导入。
2. Build command 留空。
3. Publish directory 填 `.`。
4. 部署完成后使用 Netlify 生成的 URL。

## Cloudflare Pages

1. 新建 Pages 项目，连接 Git 仓库。
2. Framework preset 选择 `None`。
3. Build command 留空。
4. Build output directory 填 `.`。

## 隐私说明

当前版本不会把上传的图片发送到服务器；图片分割、规则识别、人工复核和导出都在浏览器端完成。

## IFCB 2006-2014 数据集发布策略

`数据集/2006` 到 `数据集/2014` 全量图片约数十 GB，不建议直接放进 GitHub Pages。当前部署会包含：

- `data/species.csv`: 合并后的类别/物种库。
- `data/ifcb_datasets.json`: 2006-2014 数据集总索引、年度统计和本地相对路径。
- `data/ifcb_dataset_<year>.json`: 单年类别统计。
- `public/dataset_samples/<year>/`: 每年每类最多 1 张代表样本图。

完整训练数据保留在本地 `数据集/`，并通过 `.gitignore` 排除。
