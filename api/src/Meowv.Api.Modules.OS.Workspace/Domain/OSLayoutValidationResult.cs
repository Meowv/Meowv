namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed class OSLayoutValidationResult
{
    public List<OSLayoutIssue> Issues { get; } = [];

    public bool IsValid => Issues.TrueForAll(issue => issue.Severity != OSLayoutIssueSeverity.Error);

    public IEnumerable<OSLayoutIssue> Errors => Issues.Where(issue => issue.Severity == OSLayoutIssueSeverity.Error);

    public IEnumerable<OSLayoutIssue> Warnings => Issues.Where(issue => issue.Severity == OSLayoutIssueSeverity.Warning);

    internal void Error(string code, string path, string message)
    {
        Issues.Add(new OSLayoutIssue(OSLayoutIssueSeverity.Error, code, path, message));
    }

    internal void Warn(string code, string path, string message)
    {
        Issues.Add(new OSLayoutIssue(OSLayoutIssueSeverity.Warning, code, path, message));
    }
}