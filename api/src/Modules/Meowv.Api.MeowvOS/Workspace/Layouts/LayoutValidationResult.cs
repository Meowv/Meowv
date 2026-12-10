namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal sealed class LayoutValidationResult
{
    public List<LayoutIssue> Issues { get; } = [];

    public bool IsValid => Issues.TrueForAll(issue => issue.Severity != LayoutIssueSeverity.Error);

    public IEnumerable<LayoutIssue> Errors => Issues.Where(issue => issue.Severity == LayoutIssueSeverity.Error);

    public IEnumerable<LayoutIssue> Warnings => Issues.Where(issue => issue.Severity == LayoutIssueSeverity.Warning);

    internal void Error(string code, string path, string message)
    {
        Issues.Add(new LayoutIssue(LayoutIssueSeverity.Error, code, path, message));
    }

    internal void Warn(string code, string path, string message)
    {
        Issues.Add(new LayoutIssue(LayoutIssueSeverity.Warning, code, path, message));
    }
}