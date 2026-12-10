namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal sealed record LayoutIssue(LayoutIssueSeverity Severity, string Code, string Path, string Message);