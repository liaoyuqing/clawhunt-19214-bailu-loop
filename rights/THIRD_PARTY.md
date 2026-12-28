# 第三方依赖与许可（THIRD_PARTY）

本仓库的原创代码、题面与合成数据不包含第三方源码，仅在运行时与验证时依赖下列经 npm 获取的开源包。各包版权归其作者所有，适用其自身许可；下表列出直接依赖与主要许可类型，完整清单见 `rights/dependency-licenses.json`（158 个包，按根目录、`workspace/`、`solution/` 的锁文件与已安装 `package.json` 汇总）。

## 直接依赖

| 包 | 版本 | 用途 | 许可证 |
| --- | --- | --- | --- |
| next | 15.5.31 | App Router 框架与生产服务 | MIT |
| react | 19.1.10 | 界面组件（React 运行时） | MIT |
| react-dom | 19.1.10 | React DOM 渲染 | MIT |
| sharp | 0.35.6 | 照片解码、转码、缩放与剥离元数据 | Apache-2.0 |
| typescript | 5.9.3 | 类型系统与构建期检查 | Apache-2.0 |
| @types/node | 22.20.8 | Node 类型声明（开发用） | MIT |
| @types/react | 19.3.4 | React 类型声明（开发用） | MIT |
| @types/react-dom | 19.2.3 | ReactDOM 类型声明（开发用） | MIT |
| vitest | 3.2.7 | 独立验收器测试运行器（开发用） | MIT |
| playwright | 1.66.1 | 无头 Chromium 浏览器驱动（开发用） | Apache-2.0 |

## 传递依赖许可摘要

从锁文件汇总的 158 个包中，许可类型包括 MIT、Apache-2.0、ISC、BSD-3-Clause、0BSD、CC-BY-4.0 与 LGPL-3.0-or-later（含组合声明）。这些包仅作为依赖被安装使用，未修改源码；其中 LGPL 类组件仅以独立动态包形式被引用。未随仓库分发任何浏览器二进制或系统库。

## 使用方式

- `workspace/` 与 `solution/` 运行时依赖 next、react、react-dom、sharp；typescript 与 @types/* 为开发依赖。
- 根目录 `package.json` 仅用于验证：sharp（合成测试图片）、vitest（API/UI 用例运行）、playwright（驱动 Chromium）。
- 首次安装第三方依赖需要可访问 npm 源；运行时不需要外网与第三方账号。
