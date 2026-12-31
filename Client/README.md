# Always On TV - Frontend

This is the frontend component of the Always On TV project. It provides the user interface for the application. For the backend code, please refer to the [Themeathon/AlwaysOnTV-Backend](https://github.com/Themeathon/AlwaysOnTV-Backend) repository.

## Installation

To install the necessary dependencies, run the following command:

```
npm install
```

## Usage

### Development Server

To start the development server, use the following command:

```
npm run dev
```

This will launch the web interface and make it accessible at [http://localhost:8087](http://localhost:8087). It forwards API requests to the backend, which has to run on port 8085.

To test the Twitch or YouTube sign-in this way, also add the callback URL shown in the settings (with port 8087) to your Twitch or Google application.

### Production Build

To build the web interface for production, use the following command:

```
npm run build
```

This command will create an optimized and minified version of the code, suitable for deployment.

## Usage with AlwaysOnTV-Backend

For the full functionality of the Always On TV project, it is recommended to use this frontend in combination with the backend. You can find the backend repository at [Themeathon/AlwaysOnTV-Backend](https://github.com/Themeathon/AlwaysOnTV-Backend).

Ensure that the backend is up and running and properly configured to establish communication between the frontend and backend components.

## Contributing

Contributions to Always On TV are welcome! If you encounter any issues or have ideas for improvements, please submit an issue or a pull request on the GitHub repository.

## License

Always On TV is released under the [MIT License](LICENSE).
