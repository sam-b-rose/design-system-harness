import { StrictMode, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { Heading, Stack, token } from "@acme/ds";
import "@acme/ds/tokens.css";

const modules = import.meta.glob<Record<string, ComponentType>>("../src/components/*/examples/*.tsx", { eager: true });

const examples = Object.entries(modules).map(([path, module]) => {
  const [, component, file] = path.match(/components\/(\w+)\/examples\/([\w-]+)\.tsx$/)!;
  const title = file.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase());
  return { component, title, path: path.replace("../", "packages/ds/"), Example: Object.values(module)[0] };
});

const components = [...new Set(examples.map((example) => example.component))].sort();

function Gallery() {
  return (
    <main>
      <Stack gap="xl">
        <Heading level={1}>@acme/ds gallery</Heading>
        {components.map((component) => (
          <Stack key={component} gap="lg">
            <Heading level={2}>{component}</Heading>
            {examples
              .filter((example) => example.component === component)
              .map(({ title, path, Example }) => (
                <Stack key={path} gap="sm">
                  <Heading level={3}>{title}</Heading>
                  <p style={{ margin: 0, color: token("color.text.muted"), fontSize: token("fontSize.sm") }}>{path}</p>
                  <Example />
                </Stack>
              ))}
          </Stack>
        ))}
      </Stack>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
);
