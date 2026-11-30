import { Alert, Button, Card, Heading, Stack } from "@acme/ds";

export function ImportResults() {
  return (
    <Card>
      <Stack gap="md">
        <Heading level={2}>Import contacts</Heading>
        <Alert tone="success" title="48 contacts imported">
          3 rows were skipped: 2 had no email and 1 had an invalid email.
        </Alert>
        <Stack direction="horizontal" gap="sm">
          <Button variant="primary">Import another file</Button>
          <Button>Download skipped rows</Button>
        </Stack>
      </Stack>
    </Card>
  );
}
