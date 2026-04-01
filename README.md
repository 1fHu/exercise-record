# 运动计划与记录（Node.js + SQLite）

这是一个可直接运行的运动计划与记录应用，包含：

- 前端交互页面（新增、勾选达成、行内编辑保存）
- 后端 API（Express）
- 本地数据库（SQLite，文件 `workout.db`）
- 每周自动生成默认计划（按周一作为周起始）

## 功能覆盖

每条记录包含：

- 项目类型（如：上肢）
- 项目名称（如：俯卧撑）
- 运动日期
- 是否达成（复选框）
- 备注信息

并支持：

- 自动创建当前周计划
- 切换周查看（会自动确保该周计划存在）
- 完成后继续编辑具体内容（类型/名称/日期/备注/达成状态）

## 安装与启动

```bash
npm install
npm start
```

启动后访问：

- http://localhost:3000

## 项目结构

- `server.js`: 后端与数据库初始化
- `public/index.html`: 页面结构
- `public/styles.css`: 页面样式
- `public/app.js`: 前端交互逻辑
- `workout.db`: 运行后自动创建的 SQLite 数据库

## API 简要

- `GET /api/current-week`: 获取当前周计划（自动生成）
- `GET /api/weeks/:weekStart/items`: 获取指定日期所在周的计划
- `POST /api/weeks/:weekStart/generate`: 显式触发该周计划生成
- `POST /api/items`: 新增记录
- `PUT /api/items/:id`: 编辑整条记录
- `PATCH /api/items/:id/achieved`: 单独更新达成状态
