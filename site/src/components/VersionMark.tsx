import { Badge } from "./ui/badge";

export type VersionMarkProps = {
  version: string;
  /** Whether the release tag of this version exists */
  tagged: boolean;
  /** Shown next to a version without a tag */
  notTaggedLabel: string;
};

export function VersionMark({ version, tagged, notTaggedLabel }: VersionMarkProps) {
  return (
    <span className="version-mark">
      <span className="version-mark__version">{version}</span>
      {!tagged && (
        <Badge tone="warning" dot>
          {notTaggedLabel}
        </Badge>
      )}
    </span>
  );
}
