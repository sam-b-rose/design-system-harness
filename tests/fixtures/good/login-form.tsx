import { Button, Stack, TextField } from "@acme/ds";

export function LoginForm() {
  return (
    <form>
      <Stack gap="md">
        <TextField label="Email" name="email" type="email" required />
        <TextField label="Password" name="password" type="password" required />
        <Button variant="primary" type="submit">
          Sign in
        </Button>
      </Stack>
    </form>
  );
}
