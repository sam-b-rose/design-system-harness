import { Button, Card, Heading, Stack } from "@acme/ds";

export function IntegrationsPage() {
  return (
    <Stack gap="lg">
      <Stack gap="md" align="start">
        <Heading level={1}>Integrations</Heading>
        <Button variant="primary">Request an integration</Button>
      </Stack>
      <Card>
        <Stack gap="md">
          <Heading level={2}>Slack</Heading>
          <p>Post updates to your team's channels.</p>
          <Stack direction="horizontal" gap="sm">
            <Button>Connect</Button>
          </Stack>
        </Stack>
      </Card>
      <Card>
        <Stack gap="md">
          <Heading level={2}>GitHub</Heading>
          <p>Link pull requests and issues to your work.</p>
          <Stack direction="horizontal" gap="sm" align="center">
            <Button>Disconnect</Button>
            <a href="/integrations/github">Settings</a>
          </Stack>
        </Stack>
      </Card>
      <Card>
        <Stack gap="md">
          <Heading level={2}>Jira</Heading>
          <p>Sync tickets and their status.</p>
          <Stack direction="horizontal" gap="sm">
            <Button>Connect</Button>
          </Stack>
        </Stack>
      </Card>
    </Stack>
  );
}
