import {User} from '../models/user.models.js'
import {ApiResponse} from '../utils/api-response.js'
import {ApiError} from '../utils/api-error.js'
import {asyncHandler} from '../utils/async-handler.js'
import { emailVerificationMailGenContent, forgotPasswordMailGenContent, sendEmail } from '../utils/mail.js'
import jwt from 'jsonwebtoken'

const generateAccessAndRefreshToken = async(userId) => {
    try{
      const user = await User.findById(userId);
      const accessToken = user.generateAccessToken();
      const refreshToken = user.generateRefreshToken();
        
      user.refreshToken = refreshToken
      await user.save({validateBeforeSave:false});
      return {accessToken,refreshToken}
    }catch(err){
      throw new ApiError(500,"Something went wrong while generating access token")
    }
}

const registerUser = asyncHandler(async(req,res) => {
    const {email,username,password,role} = req.body;

    // check user already registered
    const existingUser = await User.findOne({
        $or : [{username},{email}]
    })
    if(existingUser){
        throw new ApiError(409,"user with email or username already exists",[])
    }

    // create user
   const user = await User.create({
        email,
        password,
        username,
        isEmailVerified:false
    })

   const {unHashedToken,hashedToken,tokenExpiry} =  user.generateTemporaryToken();
   user.emailVerificationToken = hashedToken;
   user.emailVerificationExpiry = tokenExpiry;

   await user.save({validateBeforeSave:false})
   await sendEmail({
    email:user?.email,
    subject:"please verify your email",
    mailgenContent: emailVerificationMailGenContent(user.username, `${req.protocol}://${req.get("host")}/api/v1/users/verify-email/${unHashedToken}`)
   })
   const createdUser = await User.findById(user._id).select("-password -refreshToken -emailVerificationToken -emailVerificationExpiry");

   if(!createdUser){
    throw new ApiError(500, "something went wrong while registering the user ")
   }

   return res.status(201).json(new ApiResponse(200,{user:createdUser},"User registered successfully and email verification has been send on your email"))
})

const loginUser = asyncHandler(async(req,res) => {
   const {email,username,password} = req.body;
   
    if(!email){
      throw new ApiError(400, "username or email is required")
    }

    const user = await User.findOne({email});
    if(!user){
      throw new ApiError(400,"User doesnot exists")
    }
    const isPasswordValid = await user.isPasswordCorrect(password);
    if(!isPasswordValid){
      throw new ApiError(400,"Invalid credentials")
    }

    const {accessToken,refreshToken} = await generateAccessAndRefreshToken(user._id);

      const loggedInUser = await User.findById(user._id).select("-password -refreshToken -emailVerificationToken -emailVerificationExpiry");

      if(!loggedInUser){
      throw new ApiError(500, "something went wrong while registering the Login ")
      }
     
      // cookies 
      const options = {
        httpOnly:true,
        secure:true
      }

      return res
      .status(200)
      .cookie("accessToken",accessToken,options)
      .cookie("refreshToken",refreshToken,options)
      .json(new ApiResponse(200,{user:loggedInUser,accessToken,refreshToken} ,"User Loggedin  Successfully"))


})

const logoutUser = asyncHandler(async(req,res) => {
  await User.findByIdAndUpdate(
    req.user._id,
    {
      $set:{
        refreshToken:''
      }
    },
    {
      new:true
    }
  )

  const options = {
    httpOnly:true,
    secure:true
  }

  return  res
           .status(200)
           .clearCookie("accessToken",options)
           .clearCookie("refreshToken",options)
           .json(new ApiResponse(200,{},"User Logged out successfully"))
})

const getCurrentUser = asyncHandler(async(req,res) => {
  return res
        .status(200)
        .json(new ApiResponse(200,req.user,"current user fetch successfully"))

})

const verifyEmail = asyncHandler(async(req,res,next) => {
  const {verificationToken} = req.params;
  if(!verificationToken){
    throw new ApiError(400,"Email verification token is missing")
  }
  let hashedToken = crypto
                   .create("sha256")
                   .update(verificationToken)
                   .digest("hex")

   const user =  await User.findOne({
      emailVerificationToken:hashedToken,
      emailVerificationExpiry:{
        $gt:Date.now()
      }
    })

    if(!user){
        throw new ApiError(400,"Token is Invalid or Expired")
    }

    user.isEmailVerified = true;
    user.emailVerificationToken = undefined;
    user.emailVerificationExpiry  = undefined;

    await user.save({validateBeforeSave:false})

    return res
           .status(200)
           .json(new ApiResponse(200,{isEmailVerified:true},"Email is verified"))

})

const resendEmailVerification = asyncHandler(async(req,res,next) => {
     const user = await User.findById(req.user?._id);
     if(!user){
      throw new ApiError(404,"User does not exist");
     }
     if(user.isEmailVerified){
      throw new ApiError(409 , "Email is already verified")
     }

     const {unHashedToken,hashedToken,tokenExpiry} =  user.generateTemporaryToken();
      user.emailVerificationToken = hashedToken;
      user.emailVerificationExpiry = tokenExpiry;

      await user.save({validateBeforeSave:false})
      await sendEmail({
        email:user?.email,
        subject:"please verify your email",
        mailgenContent: emailVerificationMailGenContent(user.username, `${req.protocol}://${req.get("host")}/api/v1/users/verify-email/${unHashedToken}`)
      })
      const createdUser = await User.findById(user._id).select("-password -refreshToken -emailVerificationToken -emailVerificationExpiry");

      if(!createdUser){
        throw new ApiError(500, "something went wrong while registering the user ")
      }

      return res.status(200).json(new ApiResponse(200,"Email verification has been send on your email"))

})

const refreshAccessToken = asyncHandler(async(req,res) => {
  const incomingRefreshToken  = req.cookie.refreshToken || req.body.refreshToken;

   if(!incomingRefreshToken){
     throw new ApiError(401,"Unauthorized Access ")
   }

   try{
    const decodeToken = jwt.verify(incomingRefreshToken,process.env.REFRESH_TOKEN_SECRET);
    const user = await User.findById(decodeToken?._id);
    if(!user){
      throw new ApiError(401,"Invalid Refresh Token")
    }

    if(incomingRefreshToken !== user?.refreshToken){
      throw new ApiError(401,"Refresh Token is Expired ")
    }

    const options = {
      httpOnly:true,
      secure:true
    }

    const {accessToken,refreshToken:newRefreshToken } =  await  generateAccessAndRefreshToken(user?._id);
    user.refreshToken = newRefreshToken;
    await user.save({validateBeforeSave:false})

    return res
           .status(200)
           .cookie("accessToken",accessToken,options)
           .cookie("refreshToken",newRefreshToken,options)
           .json(new ApiResponse(200 ,{accessToken:accessToken,refreshToken:newRefreshToken} , "Access Token Refreshed"));


   }catch(err){
      throw new ApiError(401,"Invalid Refresh Token")
   }
})

const forgotPasswordRequest = asyncHandler(async(req,res) => {
  const {email} = req.body;
  const user = await User.findOne({email});
  if(!user){
    throw new ApiError(404,'User does not exist',[])
  }

  const{unHashedToken,hashedToken,tokenExpiry} =  user.generateTemporaryToken();
  user.forgotPasswordToken = hashedToken;
  user.forgotPasswordExpiry = tokenExpiry;
  
  await user.save({validateBeforeSave:false});
  await sendEmail({
    email:user?.email,
    subject:"Password Reset Request",
    mailgenContent: forgotPasswordMailGenContent(user.username, `${process.env.FORGOT_PASSWORD_REDIRECT_URL}/${unHashedToken}`)
   })

   return res
          .status(200)
          .json(
            new ApiResponse(200,{},"Password Reset Email has been send to your Email Id")
          )
})

const resetForgotPassword = asyncHandler(async(req,res) => {
  const {resetToken} = req.params;
  const {newPassword} = req.body;

  let hashedToken = crypto
                    .createHash("sha256")
                    .update(resetToken)
                    .digest("hex")
    
   const user =  await User.findOne({
      forgotPasswordToken:hashedToken,
      forgotPasswordExpiry:{
        $gt:Date.now()
      }
    })
    if(!user){
      new ApiError(489,"Token is Invalid or Expired")
    }

    user.forgotPasswordExpiry = undefined;
    user.forgotPasswordToken = undefined;

    user.password = newPassword;
    await user.save({validateBeforeSave:false});

    return res.status(200).json(new ApiResponse(200,{},"Password Reset Successfully"))


})

const changeCurrentPassword = asyncHandler(async(req,res) => {
  const {oldPassword,newPassword} = req.body;
  const user = await  User.findById(req.user?._id);
  const  isPasswordValid =  await user.isPasswordCorrect(oldPassword);

  if(!isPasswordValid){
    throw new ApiError(400,"Invalid old password")
  }

  user.password = password;
  await user.save({validateBeforeSave:false});

  return res.status(200).json(new ApiResponse(200,{}, "Password Changed Successfully"))
})

export {
  registerUser,
  loginUser,
  logoutUser,
  getCurrentUser,
  verifyEmail,
  resendEmailVerification,
  refreshAccessToken,
  forgotPasswordRequest,
  resetForgotPassword,
  changeCurrentPassword
}