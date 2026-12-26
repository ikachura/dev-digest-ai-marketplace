import { SearchIcon } from "../components/Marks.tsx";
import { ButtonLink } from "../components/ui/button.tsx";
import { EmptyState } from "../components/ui/empty-state.tsx";
import { href } from "../lib/router.ts";
import { strings } from "../strings.ts";

export function NotFoundPage() {
  return (
    <EmptyState
      titleAs="h1"
      icon={<SearchIcon />}
      title={strings.notFound.title}
      text={strings.notFound.text}
      action={<ButtonLink href={href({ screen: "search" })}>{strings.notFound.action}</ButtonLink>}
    />
  );
}
