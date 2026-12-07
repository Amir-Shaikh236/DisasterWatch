import User from "../models/User.js"
import { SignToken, setRefreshCookie } from "../services/authService.js";
import jwt from "jsonwebtoken";
import AppError from "../utils/AppError.js";
import { ValidateLocation, ValidateRequiredFields } from "../utils/validator.js";

const register = async (req, res, next) => {
  try {
    const { firstName, lastName, email, password } = req.body;

    ValidateRequiredFields({ firstName, lastName, email, password })

    const userExist = await User.findOne({ email });
    if (userExist) return next(new AppError(403, "User with this email already exist"));

    const user = await User.create({
      firstName,
      lastName,
      email,
      password,
      refreshTokens: [],
    });

    const { accessToken, refreshToken } = SignToken(user._id, user.role);
    await User.updateOne({ _id: user._id }, { $push: { refreshTokens: refreshToken } }, { runValidators: false });

    setRefreshCookie(res, refreshToken);

    res.status(201).json({
      status: "success",
      user: { id: user._id, email: user.email, firstName: user.firstName, lastName: user.lastName },
      accessToken,
    });

  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) return next(new AppError(400, "Please enter email and password"));

    const user = await User.findOne({ email }).select("+password +refreshTokens");

    if (!user || !(await user.matchPassword(password))) return next(new AppError(401, "Incorrect email or password"));

    const { accessToken, refreshToken } = SignToken(user._id, user.role);

    const update = { $push: { refreshTokens: refreshToken } };

    if (req.cookies?.refreshToken)
      update.$pull = { refreshTokens: req.cookies.refreshToken };

    await User.updateOne({ _id: user._id }, update, { runValidators: false });

    setRefreshCookie(res, refreshToken);

    res.status(200).json({
      status: "success",
      user: { id: user._id, email: user.email, firstName: user.firstName, lastName: user.lastName },
      accessToken,
    });

  } catch (error) {
    next(error);

  }
};

const getCurrentUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return next(new AppError(404, 'User Not Found'));

    res.status(200).json({ status: 'success', user });

  } catch (error) {
    next(error)

  }
};

const refreshToken = async (req, res, next) => {
  try {
    const { refreshToken } = req.cookies;
    if (!refreshToken)
      return next(new AppError(401, "Authentication token missing"));

    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
      path: "/api/auth",
    });

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);

    } catch (error) {
      await User.updateOne(
        { refreshTokens: refreshToken },
        { $pull: { refreshTokens: refreshToken } },
      );
      return next(new AppError(403, "Session Expired or invalid token"));
    }

    const user = await User.findById(decoded.id).select("+refreshTokens");
    if (!user)
      return next(
        new AppError(
          403,
          "User Profile associated with the token is not exist",
        ),
      );

    if (!user.refreshTokens.includes(refreshToken)) {
      user.refreshTokens = [];
      await user.save({ validateBeforeSave: false });
      return next(
        new AppError(
          403,
          "Compromised token usage detected. Wiping all sessions",
        ),
      );
    }

    user.refreshTokens = user.refreshTokens.filter(
      (token) => token !== refreshToken,
    );

    const tokens = SignToken(user._id, user.role);
    user.refreshTokens.push(tokens.refreshToken);
    await user.save({ validateBeforeSave: false });

    setRefreshCookie(res, tokens.refreshToken);

    res.status(200).json({ accessToken: tokens.accessToken });
  } catch (error) {
    next(error);
  }
};

const logout = async (req, res, next) => {
  try {
    const { refreshToken } = req.cookies;
    if (!refreshToken) return next(new AppError(401, 'Refresh Token missing or invalid'))

    await User.updateOne(
      { refreshTokens: refreshToken },
      { $pull: { refreshTokens: refreshToken } },
    );

    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
      path: "/api/auth",
    });

    res.status(200).json({ status: "success", message: "logout successfully" });
  } catch (error) {
    next(error);
  }
};

const deleteUser = async (req, res, next) => {
  try {
    const { email } = req.body;
    const user = await User.findOneAndDelete({ email });
    if (!user) return next(new AppError(404, "User Not Found"));
    res.status(200).json({ status: "success", message: "User Deleted" });
  } catch (error) {
    next(error);
  }
};

const UpdateUser = async (req, res, next) => {
  try {
    const { token, notification, location } = req.body;

    const user = await User.findById(req.user._id);
    if (!user) return next(new AppError(404, "User Not Found"));

    if (typeof notification === 'boolean') {
      user.notification = notification;
    }

    if (user.notification === false) {
      user.fcmTokens = [];
      user.location = null;

      await user.save({ validateBeforeSave: false });

      return res.status(200).json({
        success: true,
        message: 'User settings updated successfully',
        notification: false,
      });
    }

    if (!token) return next(new AppError(400, 'FCM token is required for notification to be enabled'));

    if (!user.fcmTokens.includes(token)) {
      user.fcmTokens.push(token);
    }

    if (!location) return next(new AppError(400, 'Location is required for notification to be enabled'));

    const { lng, lat } = ValidateLocation(location);

    user.location = {
      type: 'Point',
      coordinates: [lng, lat],
      address: location.address
    }

    await user.save({ validateBeforeSave: false });

    res.status(200).json({
      success: true,
      message: 'User settings updated successfully',
      notification: user.notification,
    });

  } catch (error) {
    console.error('Update User Error: ', error);
    next(error);
  }
};

const promoteAdmin = async (req, res, next) => {
  const bypassSecret = process.env.E2E_BYPASS_SECRET || "e2e-test-bypass";
  if (req.headers["x-e2e-bypass-secret"] !== bypassSecret) {
    return next(new AppError(403, "E2E authorization required"));
  }

  try {
    const user = await User.findOneAndUpdate(
      { email: req.body.email },
      { $set: { role: "admin" } },
      { new: true, runValidators: true },
    );

    if (!user) return next(new AppError(404, "E2E test user not found"));

    return res.status(200).json({
      status: "success",
      user: { email: user.email, role: user.role },
    });

  } catch (error) {
    return next(error);

  }
}

export { register, login, refreshToken, logout, deleteUser, UpdateUser, getCurrentUser, promoteAdmin }

