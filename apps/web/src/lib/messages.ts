export const EMAIL_REQUIRED = "Email is required";
export const PASSWORD_REQUIRED = "Password is required";
export const EMAIL_INVALID = "Enter a valid email address";
export const PASSWORD_MIN = "At least 8 characters";
export const PASSWORD_CONFIRM_REQUIRED = "Confirm your new password";
export const CONFIRM_REQUIRED = "Confirm your password";
export const PASSWORD_MISMATCH = "Passwords do not match";
export const PASSWORD_SAME = "New password must be different from the current one";
export const FORGOT_CONFIRMATION = "If that email has an account, a reset link is on its way.";

export const TOAST_DISMISS = "Dismiss notification";
export const TOAST_UNDO = "Undo";
export const OFFLINE_BANNER = "You are offline. Your changes are kept and will be sent when you reconnect.";
export const OFFLINE_PENDING = (count: number) =>
  `You are offline. ${count} ${count === 1 ? "change is" : "changes are"} waiting and will be sent when you reconnect.`;
export const OFFLINE_RETRY_FAILED = "Some changes could not be sent. They are kept and will be retried.";
export const deleteFailed = (label: string) => `Could not delete ${label}. It has been restored - try again.`;
export const deleted = (label: string) => `${label} deleted`;
export const changeFailed = (what: string) => `Could not ${what}. The change was rolled back - try again.`;
export const TODO_CHECK_FAILED = changeFailed("update the todo");
export const TODO_PRIORITY_FAILED = changeFailed("change the priority");
export const TODO_MOVE_FAILED = changeFailed("move the todo");
export const TODO_ADD_FAILED = "Could not add the todo. What you typed is kept - try again.";
export const COMMENT_POST_FAILED = "Could not post the comment. What you typed is kept - try again.";
export const TOAST_RETRY = "Retry";
export const saveFailed = (what: string) => `Could not ${what}. Check your connection and retry.`;
