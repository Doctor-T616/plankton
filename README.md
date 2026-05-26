# FlowCam 浮游生物自动鉴定

这是一个本地运行的 FlowCam 浮游生物鉴定原型。网页负责多目标分割、完整性评估、候选类群识别和人工复核；CSV/SQLite 物种库用于整理属级鉴定特征、样品记录和可检索索引。

## 目录结构

- `data/species.csv`: 物种/类群条目和关键鉴定特征。
- `data/ifcb_datasets.json`: IFCB 2006-2014 数据集类别、数量、本地路径和在线样本索引。
- `data/observations.csv`: 每张照片或每个观测对象的记录。
- `index.html`: 本地网页应用入口。
- `src/`: 浏览器端分割、特征提取、规则识别和界面代码。
- `public/dataset_samples/`: 面向在线端展示的 2006-2014 数据集代表样本图。
- `images/raw/`: 原始显微照片，按日期或样品号建子目录。
- `images/curated/`: 已筛选、裁剪、标注后的图片。
- `build/plankton_library.sqlite`: 由脚本生成的本地数据库。
- `scripts/init_db.py`: 从 CSV 初始化 SQLite 数据库。
- `scripts/add_observation.py`: 将图片和观测信息登记进库。
- `scripts/search_library.py`: 按类群、中文名、形态特征或关键词检索。

## 快速开始

1. 启动网页：

   ```bash
   python3 -m http.server 5173
   ```

   如果 5173 已被占用，可换成其他端口，例如 `python3 -m http.server 5174`。图片在本机浏览器内处理，不会上传到外部服务器。

   上传多张图片后，右侧会出现图片队列。点击任意缩略图即可切换当前复核图片，表格导出会包含所有已导入图片的目标。

2. 初始化数据库：

   ```bash
   python3 scripts/import_ifcb_datasets.py
   python3 scripts/init_db.py
   ```

   `scripts/import_ifcb_datasets.py` 会扫描本地 `数据集/2006` 到 `数据集/2014`，把 IFCB 类别合并进 `data/species.csv`，生成年度 JSON 和 `data/ifcb_datasets.json`，并为在线页面抽取每年每类最多 1 张代表样本图。

3. 新增一张观测图片：

   ```bash
   python3 scripts/add_observation.py \
     --image images/raw/example.jpg \
     --sample-id S20260525-001 \
     --species-id chlorella_sp \
     --observer "你的名字" \
     --magnification "400x" \
     --notes "球形，绿色，单细胞"
   ```

4. 检索条目：

   ```bash
   python3 scripts/search_library.py --query 舟形 --limit 5
   python3 scripts/search_library.py --query "硅藻 链状"
   python3 scripts/search_library.py --group "蓝藻"
   ```

## 导出字段

网页导出的 CSV/JSON 会同时包含规则候选和人工复核结果：

- `coarse_prediction`: 规则初筛中文类群。
- `coarse_latin_name`: 规则初筛对应的高阶拉丁分类名，不作为种名使用。
- `prediction_rank`: 当前自动候选层级；只有 `species` 表示已自动提升到种级。
- `ifcb_species_candidate_label`: IFCB 相似检索得到的最佳种级候选。
- `ifcb_species_candidate_latin_name`: IFCB 种级候选的二名法拉丁种名。
- `ifcb_species_candidate_score`: 种级候选相似度分数。
- `ifcb_nearest_label`: 最近的 IFCB 类别，可能是属级、形态型、混合类或非生物类。
- `ifcb_nearest_rank`: 最近 IFCB 类别的分类层级。
- `manual_label`: 人工复核后的中文标签。
- `manual_species_latin_name`: 人工复核标签对应的二名法拉丁种名；非种级标签留空。
- `manual_species_id`: 选择本地库条目时的内部 ID。

当前规则识别器是基线模型，适合批量初筛和生成训练集；种级候选来自 IFCB 代表样本相似度检索，低分或非种级结果仍建议人工复核。

## IFCB 2006-2014 数据集

本地 `数据集/2006` 到 `数据集/2014` 合计包含 103 个合并类别、约 356 万张图。项目不会把全量图片提交到 GitHub；在线端发布的是类别数据库、年度统计信息和每年每类少量代表图。完整图片仍保留在本地路径，并写入 `data/ifcb_datasets.json` 供本地端追溯。

## 在线部署

这是纯静态网页，可以部署到 GitHub Pages、Netlify 或 Cloudflare Pages。具体步骤见 [`DEPLOY.md`](DEPLOY.md)。

## 建议的入库流程

1. 原图放入 `images/raw/YYYY-MM-DD/`。
2. 将清晰、可识别的个体裁剪后放入 `images/curated/类群/`。
3. 先登记到 `data/observations.csv`，鉴定不确定时 `species_id` 可留空，`confidence` 写 `low`。
4. 对稳定识别的类群，在 `data/species.csv` 增加或完善鉴定特征。
5. 每次更新 CSV 后运行 `python3 scripts/init_db.py` 重建索引。

## 字段说明

`species.csv` 重点字段：

- `species_id`: 本库内部唯一 ID，建议用英文小写和下划线。
- `scientific_name`: 学名或暂定分类名。
- `chinese_name`: 中文名。
- `major_group`: 大类，例如硅藻、绿藻、蓝藻、甲藻、轮虫、枝角类、桡足类。
- `diagnostic_features`: 可用于显微鉴定的关键特征。
- `similar_taxa`: 易混淆类群。
- `references`: 参考资料或图谱来源。

`observations.csv` 重点字段：

- `observation_id`: 观测记录唯一 ID。
- `image_path`: 图片相对路径。
- `sample_id`: 样品编号。
- `species_id`: 对应 `species.csv` 的 `species_id`。
- `confidence`: `high`、`medium`、`low` 或 `unknown`。
- `magnification`: 放大倍数。
- `location`、`collection_date`: 采样地点和日期。

## 后续可扩展

- 加入 `labels/` 保存 YOLO 或 COCO 格式标注。
- 加入 `notebooks/` 做模型训练或特征统计。
- 接入 GBIF、WoRMS 或 AlgaeBase 编号，增强分类学一致性。
- 加入 CNN/ViT 模型推理，替换当前规则基线识别器。
