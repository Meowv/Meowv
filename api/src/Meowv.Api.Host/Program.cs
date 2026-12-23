var builder = ApiConfiguration.CreateBuilder(args);

builder.AddMeowvLogging();
builder.Services.AddMeowvInfrastructure(builder.Configuration);
builder.AddMeowvSystem();
builder.AddMeowvModules();

var app = builder.Build();

app.UseMeowvPipeline();
app.MapMeowvSystem();
app.MapMeowvModules();

app.Run();

public partial class Program;