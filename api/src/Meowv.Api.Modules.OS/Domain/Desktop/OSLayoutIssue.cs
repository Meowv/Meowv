namespace Meowv.Api.Modules.OS.Domain.Desktop;

public sealed record OSLayoutIssue(OSLayoutIssueSeverity Severity, string Code, string Path, string Message);