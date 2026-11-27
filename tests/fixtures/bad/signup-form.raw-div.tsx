import { Alert, Button, TextField } from "@acme/ds";

export function SignupForm() {
  return (
    <form>
      <div className="grid gap-4">
        <Alert tone="danger">We could not create your account.</Alert>
        <TextField label="Name" name="name" required />
        <TextField label="Email" name="email" type="email" error="That email is already registered." required />
        <TextField label="Password" name="password" type="password" required />
        <Button variant="primary" type="submit">
          Create account
        </Button>
      </div>
    </form>
  );
}
