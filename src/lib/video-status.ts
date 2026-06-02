export interface VideoStatusMeta {
  cls: string;
  label: string;
  hint?: string;
}

/** 爱奇艺开放平台视频状态 */
export const VIDEO_STATUS_MAP: Record<string, VideoStatusMeta> = {
  PUBLISHED: { cls: "bg-ac1 text-ac", label: "已发布" },
  PUBLISH_FAIL: { cls: "bg-dg1 text-dg", label: "发布失败" },
  AUDITING: { cls: "bg-wn1 text-wn", label: "审核中" },
  COVER_RELEASING: {
    cls: "bg-wn1 text-wn",
    label: "封面处理中",
    hint: "平台正在处理自定义封面，完成后将自动进入审核。通常需数分钟，请稍后刷新查看。",
  },
};

export function getVideoStatus(status: string): VideoStatusMeta {
  return VIDEO_STATUS_MAP[status] || { cls: "bg-c2 text-t2", label: status };
}

export function hasCoverReleasing(videos: { status: string }[]): boolean {
  return videos.some((v) => v.status === "COVER_RELEASING");
}
