---
name: omni-video-storyboard
description: "把创意写成短视频分镜，或调用 Gemini Omni 生成 MP4。Use for video prompts, shot timing, camera movement and clip generation."
---

先看用户要的是分镜、提示词还是成片。分镜可在聊天里按时间段写出主体动作、机位变化和结尾画面。一个短镜头优先选一个可辨认的动作；有多个镜头时保持角色外观、光线方向与空间关系连续。

需要成片时用 `insait_generate_video`。工具接收 `prompt` 与可选整秒数 `seconds`，每次生成一段 3 至 15 秒的 MP4，默认 3 秒。提示词中给出动作顺序、节奏和摄影机运动。长于单次上限的需求先交付可执行的分镜方案，由用户选择要生成的片段。参考素材目前只能转述为文字条件。

工具成功时把返回的 Markdown 播放链接原样保留在回复中。单纯写分镜、解读已有视频和修改提示词无需触发生成。若上游调用失败，告知结果并等用户决定是否重试。
