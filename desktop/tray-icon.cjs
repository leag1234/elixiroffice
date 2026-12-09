// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {nativeImage}=require('electron');
module.exports={create(filename){
 const image=nativeImage.createFromPath(filename);
 if(!image.isEmpty())return image;
 return nativeImage.createEmpty();
}};
