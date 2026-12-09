namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed record OSLayoutIssue(OSLayoutIssueSeverity Severity, string Code, string Path, string Message);