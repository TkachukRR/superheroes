# Build: restore and publish the API with the .NET SDK image.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Superheroes.Api/Superheroes.Api.csproj Superheroes.Api/
RUN dotnet restore Superheroes.Api/Superheroes.Api.csproj
COPY Superheroes.Api/ Superheroes.Api/
RUN dotnet publish Superheroes.Api/Superheroes.Api.csproj -c Release -o /app --no-restore

# Run: only the ASP.NET Core runtime, as the image's non-root user.
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app .
USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "Superheroes.Api.dll"]
