import { CopyCommand } from "../components/CopyCommand.tsx";
import { ExternalLink } from "../components/Facts.tsx";
import { CodeBlock } from "../components/ui/code-block.tsx";
import { strings } from "../strings.ts";
import "./GettingStartedPage.css";

const text = strings.gettingStarted;

export function GettingStartedPage() {
  return (
    <div className="content getting-started">
      <div className="getting-started__intro">
        <h1>{text.title}</h1>
        <p className="lead">{text.intro}</p>
      </div>
      <ol className="steps">
        {text.steps.map((step, i) => (
          <li className="steps__item" key={step.id}>
            <span className="steps__number" aria-hidden="true">
              {i + 1}
            </span>
            <div className="steps__body">
              <h2 className="steps__title">{step.title}</h2>
              <p className="measure">{step.text}</p>
              <CodeBlock
                code={step.command}
                label={text.runIn(text.places[step.place])}
                action={
                  <CopyCommand
                    command={step.command}
                    label={text.copy}
                    copiedLabel={strings.install.copied}
                    failedText={strings.install.copyFailed}
                    size="sm"
                  />
                }
              />
            </div>
          </li>
        ))}
      </ol>
      <section className="getting-started__note">
        <h2>{text.updatesTitle}</h2>
        <p className="measure">{text.updatesText}</p>
      </section>
      <section className="getting-started__note">
        <h2>{text.stableTitle}</h2>
        <p className="measure">{text.stableText}</p>
        <p>
          <ExternalLink className="action-link" href={strings.links.releasesDoc}>
            {text.stableLink}
          </ExternalLink>
        </p>
      </section>
    </div>
  );
}
