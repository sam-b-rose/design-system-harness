import { Button, Card, Heading, Stack, TextField, token } from "@acme/ds";

export function WorkspaceSettings() {
  return (
    <Stack gap="lg">
      <Heading level={1}>Workspace settings</Heading>
      <Card>
        <form>
          <Stack gap="md">
            <Heading level={2}>General</Heading>
            <TextField label="Workspace name" name="workspaceName" />
            <Stack direction="horizontal" gap="sm">
              <Button variant="primary" type="submit">
                Save changes
              </Button>
            </Stack>
          </Stack>
        </form>
      </Card>
      <Card>
        <form>
          <Stack gap="md">
            <Heading level={2}>Security</Heading>
            <TextField label="Current password" name="currentPassword" type="password" required />
            <TextField
              label="New password"
              name="newPassword"
              type="password"
              error="Use at least 12 characters."
              required
            />
            <Stack direction="horizontal" gap="sm">
              <Button type="submit">Update password</Button>
            </Stack>
          </Stack>
        </form>
      </Card>
      <Card>
        <Stack gap="md">
          <Heading level={2}>Billing</Heading>
          <Stack direction="horizontal" gap="xl">
            <Stack gap="xs">
              <Heading level={3}>Current plan</Heading>
              <p style={{ margin: 0, color: token("color.text.muted") }}>Team, billed monthly</p>
            </Stack>
            <Stack gap="xs">
              <Heading level={3}>Payment method</Heading>
              <p style={{ margin: 0, color: token("color.text.muted") }}>Visa ending in 4242</p>
            </Stack>
          </Stack>
          <Stack direction="horizontal" gap="sm" align="center">
            <Button>Change plan</Button>
            <a href="/invoices">View invoices</a>
          </Stack>
        </Stack>
      </Card>
    </Stack>
  );
}
